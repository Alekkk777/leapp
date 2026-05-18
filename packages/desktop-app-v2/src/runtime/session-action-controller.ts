import { FetchHttpHandler } from "@smithy/fetch-http-handler";
import { SSO } from "@aws-sdk/client-sso";
import type { INativeService } from "../../../core/src/interfaces/i-native-service";
import { CloudProviderType } from "../../../core/src/models/cloud-provider-type";
import { constants } from "../../../core/src/models/constants";
import type { Session } from "../../../core/src/models/session";
import { AwsCoreService } from "../../../core/src/services/aws-core-service";
import { AwsSamlAssertionExtractionService } from "../../../core/src/services/aws-saml-assertion-extraction-service";
import { AwsSsoOidcService } from "../../../core/src/services/aws-sso-oidc.service";
import { BehaviouralSubjectService } from "../../../core/src/services/behavioural-subject-service";
import { FileService } from "../../../core/src/services/file-service";
import { LogService } from "../../../core/src/services/log-service";
import { Repository } from "../../../core/src/services/repository";
import { AwsParentSessionFactory } from "../../../core/src/services/session/aws/aws-parent-session.factory";
import { AwsIamRoleChainedService } from "../../../core/src/services/session/aws/aws-iam-role-chained-service";
import { AwsIamRoleFederatedService } from "../../../core/src/services/session/aws/aws-iam-role-federated-service";
import { AwsIamUserService } from "../../../core/src/services/session/aws/aws-iam-user-service";
import { AwsSsoRoleService } from "../../../core/src/services/session/aws/aws-sso-role-service";
import type { CreateSessionRequest } from "../../../core/src/services/session/create-session-request";

const sessionType = {
  awsIamUser: "awsIamUser",
  awsIamRoleFederated: "awsIamRoleFederated",
  awsIamRoleChained: "awsIamRoleChained",
  awsSsoRole: "awsSsoRole",
  azure: "azure",
  localstack: "localstack",
} as const;

const sessionStatus = {
  inactive: 0,
  pending: 1,
  active: 2,
} as const;

export type AwsCredentialInfo = {
  sessionToken: {
    aws_access_key_id: string;
    aws_secret_access_key: string;
    aws_session_token: string;
  };
};

type AwsCredentialFileService = {
  generateCredentials: (sessionId: string) => Promise<AwsCredentialInfo>;
  applyCredentials: (sessionId: string, credentialsInfo: AwsCredentialInfo) => Promise<void>;
};

type AwsCredentialFileServices = {
  getSupport: (session: Session) => SessionActionSupport;
  generateCredentials: (sessionId: string) => Promise<AwsCredentialInfo>;
  applyCredentials: (sessionId: string, credentialsInfo: AwsCredentialInfo) => Promise<void>;
};

type ExecFileFn = (file: string, args: string[], callback: (error: Error | null, stdout: string, stderr: string) => void) => void;
function createAwsHttpHandler() {
  return new FetchHttpHandler({ requestTimeout: constants.timeout });
}

function createMfaCodePrompter() {
  return {
    promptForMFACode(sessionName: string, callback: (value: string) => void) {
      const code = window.prompt(`Enter the MFA code for ${sessionName}`)?.trim();
      callback(code || constants.confirmClosed);
    },
  };
}

function promisifyExecFile(execFile: ExecFileFn, file: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(file, args, (error, stdout, stderr) => {
      if (error) {
        reject(Object.assign(error, { stdout, stderr }));
        return;
      }

      resolve({ stdout, stderr });
    });
  });
}

async function openUrlInExternalBrowser(nativeService: INativeService, execFile: ExecFileFn, url: string) {
  const platform = nativeService.process?.platform;

  if (platform === "darwin") {
    await promisifyExecFile(execFile, "open", [url]);
    return;
  }

  if (platform === "win32") {
    await promisifyExecFile(execFile, "cmd", ["/c", "start", "", url]);
    return;
  }

  if (platform === "linux") {
    await promisifyExecFile(execFile, "xdg-open", [url]);
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
}

function createAwsSsoVerificationWindowService(nativeService: INativeService, execFile: ExecFileFn) {
  return {
    async openVerificationWindow(
      registerClientResponse: { clientId?: string; clientSecret?: string },
      startDeviceAuthorizationResponse: { deviceCode?: string; verificationUriComplete?: string },
      _windowModality?: string,
      _onWindowClose?: () => void
    ) {
      const verificationUri = startDeviceAuthorizationResponse.verificationUriComplete?.trim();
      if (!verificationUri) {
        throw new Error("AWS SSO verification URL is missing.");
      }

      // Extract and log the user code so the user can confirm the auth
      const userCode = verificationUri.includes("?user_code=")
        ? verificationUri.split("?user_code=")[1]
        : null;
      if (userCode) {
        console.info(`[Leapp] AWS SSO user code: ${userCode}`);
      }

      await openUrlInExternalBrowser(nativeService, execFile, verificationUri);

      return {
        clientId: registerClientResponse.clientId ?? "",
        clientSecret: registerClientResponse.clientSecret ?? "",
        deviceCode: startDeviceAuthorizationResponse.deviceCode ?? "",
      };
    },
  };
}

function createAwsFederatedAuthenticationService(
  nativeService: INativeService & { requireModule?: (moduleId: string) => any },
  assertionExtractionService: AwsSamlAssertionExtractionService
) {
  const remote = nativeService.requireModule?.("@electron/remote");
  const BrowserWindow = remote?.BrowserWindow;
  const currentWindow = remote?.getCurrentWindow?.();
  let authenticationWindow: any = null;

  const ensureBrowserWindow = () => {
    if (!BrowserWindow) {
      throw new Error("Electron remote BrowserWindow is unavailable in the v2 renderer.");
    }
  };

  const closeAuthenticationWindow = async () => {
    if (!authenticationWindow) {
      return;
    }

    try {
      authenticationWindow.removeAllListeners?.();
      authenticationWindow.close();
    } catch {
      // Ignore close races while the auth window is tearing down.
    } finally {
      authenticationWindow = null;
    }
  };

  const createAuthenticationWindow = (targetUrl: string, show: boolean, title?: string) => {
    ensureBrowserWindow();

    const [currentX, currentY] = currentWindow?.getPosition?.() ?? [0, 0];
    const nextWindow = new BrowserWindow({
      width: 514,
      height: 550,
      resizable: true,
      show,
      title,
      x: currentX + 250,
      y: currentY + 100,
      webPreferences: {
        devTools: true,
        worldSafeExecuteJavaScript: true,
        partition: `persist:leapp-${btoa(targetUrl)}`,
      },
    });

    nextWindow.setMenuBarVisibility?.(false);
    nextWindow.removeMenu?.();
    nextWindow.setMenu?.(null);
    nextWindow.on("closed", () => {
      if (authenticationWindow === nextWindow) {
        authenticationWindow = null;
      }
    });

    authenticationWindow = nextWindow;
    return nextWindow;
  };

  return {
    async needAuthentication(idpUrl: string): Promise<boolean> {
      const trimmedUrl = idpUrl?.trim();
      if (!trimmedUrl) {
        throw new Error("The IdP URL is missing for this AWS federated session.");
      }

      const idpWindow = createAuthenticationWindow(trimmedUrl, false);

      return new Promise<boolean>((resolve, reject) => {
        let settled = false;
        const timeout = window.setTimeout(() => {
          if (settled) {
            return;
          }

          settled = true;
          void closeAuthenticationWindow();
          reject(new Error("SAML authentication timeout exceeded."));
        }, 5000);

        idpWindow.webContents.session.webRequest.onBeforeRequest((details: any, callback: (response: { cancel: boolean }) => void) => {
          if (settled) {
            callback({ cancel: false });
            return;
          }

          if (assertionExtractionService.isAuthenticationUrl(CloudProviderType.aws, details.url)) {
            settled = true;
            window.clearTimeout(timeout);
            callback({ cancel: false });
            void closeAuthenticationWindow();
            resolve(true);
            return;
          }

          if (assertionExtractionService.isSamlAssertionUrl(CloudProviderType.aws, details.url)) {
            settled = true;
            window.clearTimeout(timeout);
            callback({ cancel: false });
            void closeAuthenticationWindow();
            resolve(false);
            return;
          }

          callback({ cancel: false });
        });

        void idpWindow.loadURL(trimmedUrl).catch((error: Error) => {
          if (settled) {
            return;
          }

          settled = true;
          window.clearTimeout(timeout);
          void closeAuthenticationWindow();
          reject(error);
        });
      });
    },
    async awsSignIn(idpUrl: string, needToAuthenticate: boolean): Promise<string> {
      const trimmedUrl = idpUrl?.trim();
      if (!trimmedUrl) {
        throw new Error("The IdP URL is missing for this AWS federated session.");
      }

      const idpWindow = createAuthenticationWindow(trimmedUrl, needToAuthenticate, "IDP - Login");

      return new Promise<string>((resolve, reject) => {
        let settled = false;

        idpWindow.webContents.session.webRequest.onBeforeRequest((details: any, callback: (response: { cancel: boolean }) => void) => {
          if (settled) {
            callback({ cancel: false });
            return;
          }

          if (assertionExtractionService.isSamlAssertionUrl(CloudProviderType.aws, details.url)) {
            settled = true;
            callback({ cancel: true });

            try {
              const samlResponse = assertionExtractionService.extractAwsSamlResponse(details);
              void closeAuthenticationWindow();
              resolve(samlResponse);
            } catch (error) {
              void closeAuthenticationWindow();
              reject(error);
            }

            return;
          }

          callback({ cancel: false });
        });

        void idpWindow.loadURL(trimmedUrl).catch((error: Error) => {
          if (settled) {
            return;
          }

          settled = true;
          void closeAuthenticationWindow();
          reject(error);
        });
      });
    },
    closeAuthenticationWindow,
  };
}

class DesktopKeychainBridge {
  constructor(
    private readonly nativeService: INativeService & {
      keytar?: { setPassword: Function; getPassword: Function; deletePassword?: Function; deleteSecret?: Function } | null;
    },
    private readonly execFile: ExecFileFn
  ) {}

  async saveSecret(service: string, account: string, password: string): Promise<void> {
    if (this.nativeService.keytar?.setPassword) {
      await this.nativeService.keytar.setPassword(service, account, password ?? "<EMPTY>");
      return;
    }

    await this.runMacSecurity(["add-generic-password", "-U", "-s", service, "-a", account, "-w", password ?? "<EMPTY>"]);
  }

  async getSecret(service: string, account: string): Promise<string | null> {
    if (this.nativeService.keytar?.getPassword) {
      return this.nativeService.keytar.getPassword(service, account);
    }

    try {
      const { stdout } = await this.runMacSecurity(["find-generic-password", "-s", service, "-a", account, "-w"]);
      return stdout.trim();
    } catch {
      return null;
    }
  }

  async deleteSecret(service: string, account: string): Promise<boolean> {
    if (this.nativeService.keytar?.deletePassword) {
      return this.nativeService.keytar.deletePassword(service, account);
    }

    if (this.nativeService.keytar?.deleteSecret) {
      return this.nativeService.keytar.deleteSecret(service, account);
    }

    try {
      await this.runMacSecurity(["delete-generic-password", "-s", service, "-a", account]);
      return true;
    } catch {
      return false;
    }
  }

  private async runMacSecurity(args: string[]) {
    if (this.nativeService.process?.platform !== "darwin") {
      throw new Error("Keychain bridge fallback is currently only available on macOS.");
    }

    return promisifyExecFile(this.execFile, "security", args);
  }
}

function createAwsCredentialFileServices({
  behaviouralSubjectService,
  repository,
  fileService,
  nativeService,
  logService,
  awsCoreService,
}: {
  behaviouralSubjectService: BehaviouralSubjectService;
  repository: Repository;
  fileService: FileService;
  nativeService: INativeService;
  logService: LogService;
  awsCoreService: AwsCoreService;
}): AwsCredentialFileServices {
  let initializedServices:
    | {
        iamUserService: AwsCredentialFileService;
        iamRoleFederatedService: AwsCredentialFileService;
        iamRoleChainedService: AwsCredentialFileService;
        ssoRoleService: AwsCredentialFileService;
      }
    | null = null;
  let initializationError: Error | null = null;

  const federatedRuntimeReason = "AWS federated auth could not initialize in the current v2 renderer runtime.";
  const chainedParentReason =
    "Chained credential-file generation in v2 currently requires an IAM user, AWS federated, or AWS Identity Center parent session.";
  const supportedChainedParentTypes = new Set([
    sessionType.awsIamUser,
    sessionType.awsIamRoleFederated,
    sessionType.awsSsoRole,
  ]);

  const ensureInitialized = () => {
    if (initializedServices) {
      return initializedServices;
    }

    if (initializationError) {
      throw initializationError;
    }

    try {
      const execFile =
        nativeService.requireModule?.("node:child_process")?.execFile ??
        nativeService.requireModule?.("child_process")?.execFile;

      if (!execFile) {
        throw new Error("Unable to access child_process.execFile from the v2 renderer runtime.");
      }

      const keychainService = new DesktopKeychainBridge(nativeService as any, execFile as ExecFileFn);
      const mfaCodePrompter = createMfaCodePrompter();
      const assertionExtractionService = new AwsSamlAssertionExtractionService();
      const federatedAuthenticationService = createAwsFederatedAuthenticationService(nativeService, assertionExtractionService);
      let ssoRoleService: AwsSsoRoleService | null = null;
      const ssoParentService: Pick<AwsSsoRoleService, "generateCredentialsProxy"> = {
        async generateCredentialsProxy() {
          if (!ssoRoleService) {
            throw new Error("AWS Identity Center runtime is not initialized in the current v2 renderer runtime.");
          }

          return ssoRoleService.generateCredentialsProxy(...arguments);
        },
      };

      const iamUserService = new AwsIamUserService(
        behaviouralSubjectService,
        repository,
        mfaCodePrompter,
        mfaCodePrompter,
        keychainService,
        fileService,
        awsCoreService
      );
      const iamRoleFederatedService = new AwsIamRoleFederatedService(
        behaviouralSubjectService,
        repository,
        fileService,
        awsCoreService,
        federatedAuthenticationService,
        repository.getWorkspace().samlRoleSessionDuration || constants.samlRoleSessionDuration
      );
      const parentSessionFactory = new AwsParentSessionFactory(
        iamUserService,
        iamRoleFederatedService,
        ssoParentService as AwsSsoRoleService
      );
      const iamRoleChainedService = new AwsIamRoleChainedService(
        behaviouralSubjectService,
        repository,
        awsCoreService,
        fileService,
        iamUserService,
        parentSessionFactory
      );
      const awsSsoOidcService = new AwsSsoOidcService(createAwsSsoVerificationWindowService(nativeService, execFile as ExecFileFn) as any, repository, true);
      ssoRoleService = new AwsSsoRoleService(
        behaviouralSubjectService,
        repository,
        fileService,
        keychainService as any,
        awsCoreService,
        nativeService,
        awsSsoOidcService
      );
      const ssoClientsByRegion = new Map<string, SSO>();
      const notifyIntegrationChange = () => {
        behaviouralSubjectService.setIntegrations([...repository.listAwsSsoIntegrations(), ...repository.listAzureIntegrations()]);
      };

      ssoRoleService.setAwsIntegrationDelegate({
        async getAccessToken(configurationId: string, region: string, portalUrl: string, forceRefresh = false) {
          const integration = repository.getAwsSsoIntegration(configurationId);
          const accessTokenKey = `aws-sso-integration-access-token-${configurationId}`;
          const savedAccessToken = forceRefresh ? null : await keychainService.getSecret(constants.appName, accessTokenKey);
          const expiration = integration.accessTokenExpiration ? new Date(integration.accessTokenExpiration).getTime() : undefined;

          if (savedAccessToken && (!expiration || expiration > Date.now())) {
            if (!integration.isOnline) {
              repository.updateAwsSsoIntegration(
                integration.id,
                integration.alias,
                integration.region,
                integration.portalUrl,
                integration.browserOpening,
                true,
                integration.accessTokenExpiration
              );
              notifyIntegrationChange();
            }

            return savedAccessToken;
          }

          if (!portalUrl?.trim()) {
            throw new Error("The AWS SSO portal URL is missing for this integration.");
          }

          const loginResponse = await awsSsoOidcService.login(configurationId, region, portalUrl.trim());

          await keychainService.saveSecret(constants.appName, accessTokenKey, loginResponse.accessToken);
          repository.updateAwsSsoIntegration(
            integration.id,
            integration.alias,
            integration.region,
            portalUrl.trim(),
            integration.browserOpening,
            true,
            loginResponse.expirationTime.toISOString()
          );
          notifyIntegrationChange();

          return loginResponse.accessToken;
        },
        async getRoleCredentials(accessToken: string, region: string, roleArn: string) {
          const client =
            ssoClientsByRegion.get(region) ??
            (() => {
              const nextClient = new SSO({ region });
              ssoClientsByRegion.set(region, nextClient);
              return nextClient;
            })();

          return client.getRoleCredentials({
            accountId: roleArn.substring(13, 25),
            roleName: roleArn.split("/")[1],
            accessToken,
          });
        },
      });

      initializedServices = {
        iamUserService,
        iamRoleFederatedService,
        iamRoleChainedService,
        ssoRoleService,
      };

      return initializedServices;
    } catch (error) {
      initializationError = error instanceof Error ? error : new Error("Unable to initialize AWS credential-file services.");
      throw initializationError;
    }
  };

  const getChainedSupport = (session: Session): SessionActionSupport => {
    const parentSessionId = (session as Session & { parentSessionId?: string }).parentSessionId;
    if (!parentSessionId) {
      return {
        canStart: false,
        startReason: "The parent session is missing for this chained AWS session.",
        canStop: true,
        canRefresh: false,
        refreshReason: "The parent session is missing for this chained AWS session.",
      };
    }

    try {
      const parentSession = repository.getSessionById(parentSessionId);
      if (!supportedChainedParentTypes.has(parentSession.type)) {
        return {
          canStart: false,
          startReason: chainedParentReason,
          canStop: true,
          canRefresh: false,
          refreshReason: chainedParentReason,
        };
      }

      const parentSupport = getSupport(parentSession);
      if (!parentSupport.canStart || !parentSupport.canRefresh) {
        const startReason = parentSupport.startReason ?? parentSupport.refreshReason ?? "The parent session is not ready for chained AWS credentials.";
        const refreshReason = parentSupport.refreshReason ?? parentSupport.startReason ?? startReason;
        return {
          canStart: false,
          startReason,
          canStop: true,
          canRefresh: false,
          refreshReason,
        };
      }
    } catch {
      return {
        canStart: false,
        startReason: "The parent session is missing for this chained AWS session.",
        canStop: true,
        canRefresh: false,
        refreshReason: "The parent session is missing for this chained AWS session.",
      };
    }

    try {
      ensureInitialized();
      return {
        canStart: true,
        canStop: true,
        canRefresh: true,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to initialize the AWS credential-file runtime.";
      return {
        canStart: false,
        startReason: message,
        canStop: true,
        canRefresh: false,
        refreshReason: message,
      };
    }
  };

  const getSupport = (session: Session): SessionActionSupport => {
    if (session.type === sessionType.awsIamUser) {
      try {
        ensureInitialized();
        return {
          canStart: true,
          canStop: true,
          canRefresh: true,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to initialize the AWS credential-file runtime.";
        return {
          canStart: false,
          startReason: message,
          canStop: true,
          canRefresh: false,
          refreshReason: message,
        };
      }
    }

    if (session.type === sessionType.awsIamRoleChained) {
      return getChainedSupport(session);
    }

    if (session.type === sessionType.awsIamRoleFederated) {
      const idpUrlId = (session as Session & { idpUrlId?: string }).idpUrlId;
      if (!idpUrlId) {
        return {
          canStart: false,
          startReason: "The IdP URL is missing for this AWS federated session.",
          canStop: true,
          canRefresh: false,
          refreshReason: "The IdP URL is missing for this AWS federated session.",
        };
      }

      try {
        repository.getIdpUrl(idpUrlId);
        ensureInitialized();
        return {
          canStart: true,
          canStop: true,
          canRefresh: true,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : federatedRuntimeReason;
        return {
          canStart: false,
          startReason: message,
          canStop: true,
          canRefresh: false,
          refreshReason: message,
        };
      }
    }

    if (session.type === sessionType.awsSsoRole) {
      const integrationId = (session as Session & { awsSsoConfigurationId?: string }).awsSsoConfigurationId;
      if (!integrationId) {
        return {
          canStart: false,
          startReason: "The AWS SSO integration is missing for this session.",
          canStop: true,
          canRefresh: false,
          refreshReason: "The AWS SSO integration is missing for this session.",
        };
      }

      try {
        repository.getAwsSsoIntegration(integrationId);
        ensureInitialized();
        return {
          canStart: true,
          canStop: true,
          canRefresh: true,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to initialize the AWS SSO runtime.";
        return {
          canStart: false,
          startReason: message,
          canStop: true,
          canRefresh: false,
          refreshReason: message,
        };
      }
    }

    return {
      canStart: false,
      startReason: "This session type is not wired yet in the React dashboard.",
      canStop: false,
      stopReason: "This session type is not wired yet in the React dashboard.",
      canRefresh: false,
      refreshReason: "This session type is not wired yet in the React dashboard.",
    };
  };

  const getService = (session: Session): AwsCredentialFileService => {
    const services = ensureInitialized();

    if (session.type === sessionType.awsIamUser) {
      return services.iamUserService;
    }

    if (session.type === sessionType.awsIamRoleChained) {
      return services.iamRoleChainedService;
    }

    if (session.type === sessionType.awsIamRoleFederated) {
      return services.iamRoleFederatedService;
    }

    if (session.type === sessionType.awsSsoRole) {
      return services.ssoRoleService;
    }

    throw new Error(federatedRuntimeReason);
  };

  return {
    getSupport,
    async generateCredentials(sessionId: string) {
      const session = repository.getSessionById(sessionId);
      return getService(session).generateCredentials(sessionId);
    },
    async applyCredentials(sessionId: string, credentialsInfo: AwsCredentialInfo) {
      const session = repository.getSessionById(sessionId);
      await getService(session).applyCredentials(sessionId, credentialsInfo);
    },
  };
}

export type SessionActionSupport = {
  canStart: boolean;
  startReason?: string;
  canStop: boolean;
  stopReason?: string;
  canRefresh: boolean;
  refreshReason?: string;
};

export type SessionUpdateParams = {
  sessionName?: string;
  region?: string;
  profileId?: string;
  roleArn?: string;
  idpArn?: string;
  roleSessionName?: string;
};

type SessionActionController = {
  getSupport: (session: Session) => SessionActionSupport;
  start: (sessionId: string) => Promise<void>;
  stop: (sessionId: string) => Promise<void>;
  refresh: (sessionId: string) => Promise<void>;
  generateCredentials: (sessionId: string) => Promise<AwsCredentialInfo>;
  openWebConsole: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  updateSession: (sessionId: string, params: SessionUpdateParams) => Promise<void>;
  duplicateSession: (sessionId: string) => Promise<void>;
};

class DesktopAwsSessionService {
  constructor(
    private readonly sessionNotifier: BehaviouralSubjectService,
    private readonly repository: Repository,
    private readonly awsCoreService: AwsCoreService,
    private readonly fileService: FileService,
    private readonly credentialFileServices: AwsCredentialFileServices
  ) {}

  async start(sessionId: string): Promise<void> {
    try {
      if (this.hasOtherPendingSessionWithSameProfile(sessionId)) {
        throw new Error("Pending session with same named profile");
      }

      await this.stopActiveSessionsWithSameProfile(sessionId);
      this.sessionLoading(sessionId);
      const credentialsInfo = await this.generateCredentials(sessionId);
      await this.applyCredentials(sessionId, credentialsInfo);
      this.sessionActivated(sessionId);
    } catch (error) {
      this.sessionError(sessionId, error);
    }
  }

  async rotate(sessionId: string): Promise<void> {
    try {
      this.sessionLoading(sessionId);
      const credentialsInfo = await this.generateCredentials(sessionId);
      await this.applyCredentials(sessionId, credentialsInfo);
      this.sessionActivated(sessionId);
    } catch (error) {
      this.sessionError(sessionId, error);
    }
  }

  async stop(sessionId: string): Promise<void> {
    if (this.isInactive(sessionId)) {
      return;
    }

    try {
      await this.deApplyConfigProfileCommand(sessionId).catch(() => undefined);
      await this.deApplyCredentials(sessionId).catch(() => undefined);
      this.sessionDeactivated(sessionId);
    } catch (error) {
      this.sessionError(sessionId, error);
    }
  }

  async create(_: CreateSessionRequest): Promise<void> {
    throw new Error("Session creation is not part of the section 3 dashboard slice.");
  }

  async update(sessionId: string, params: Partial<Session>): Promise<void> {
    const current = this.repository.getSessionById(sessionId);
    if (current.status === sessionStatus.active || current.status === sessionStatus.pending) {
      await this.stop(sessionId);
    }
    const updated = { ...current, ...params, sessionId, status: sessionStatus.inactive };
    this.repository.updateSession(sessionId, updated as Session);
    this.sessionNotifier.setSessions(this.repository.getSessions());
  }

  async generateCredentialsProxy(sessionId: string) {
    return this.generateCredentials(sessionId);
  }

  async generateCredentials(sessionId: string) {
    return this.credentialFileServices.generateCredentials(sessionId);
  }

  async applyCredentials(sessionId: string, credentialsInfo: AwsCredentialInfo): Promise<void> {
    await this.credentialFileServices.applyCredentials(sessionId, credentialsInfo);
  }

  async deApplyCredentials(sessionId: string): Promise<void> {
    const session = this.repository.getSessionById(sessionId) as Session & { profileId?: string };
    const profileName = this.repository.getProfileName(session.profileId ?? "");
    const credentialsFile = await this.fileService.iniParseSync(this.awsCoreService.awsCredentialPath());
    delete credentialsFile[profileName];
    await this.fileService.replaceWriteSync(this.awsCoreService.awsCredentialPath(), credentialsFile);
  }

  removeSecrets(_: string): void {}

  async delete(sessionId: string): Promise<void> {
    const session = this.repository.getSessionById(sessionId);
    if (session.status === sessionStatus.active || session.status === sessionStatus.pending) {
      await this.stop(sessionId);
    }
    // Also stop and remove chained sessions that depend on this one
    const dependants = this.repository.getSessions().filter(
      (s) => (s as Session & { parentSessionId?: string }).parentSessionId === sessionId
    );
    for (const dep of dependants) {
      if (dep.status === sessionStatus.active || dep.status === sessionStatus.pending) {
        await this.stop(dep.sessionId);
      }
      this.repository.deleteSession(dep.sessionId);
    }
    this.repository.deleteSession(sessionId);
    this.sessionNotifier.setSessions(this.repository.getSessions());
  }

  async duplicate(sessionId: string): Promise<void> {
    const session = this.repository.getSessionById(sessionId);
    const newId = Math.random().toString(36).slice(2, 18);
    const copy = {
      ...session,
      sessionId: newId,
      sessionName: session.sessionName + " (copy)",
      status: sessionStatus.inactive,
      startDateTime: undefined,
    } as Session;
    this.repository.addSession(copy);
    this.sessionNotifier.setSessions(this.repository.getSessions());
  }

  async validateCredentials(_: string): Promise<boolean> {
    return false;
  }

  async getCloneRequest(_: Session): Promise<CreateSessionRequest> {
    throw new Error("Session cloning stays outside the section 3 dashboard slice.");
  }

  async getAccountNumberFromCallerIdentity(_: Session): Promise<string> {
    throw new Error("Account introspection is not available in the section 3 dashboard slice.");
  }

  private sessionDeactivated(sessionId: string): void {
    const sessions = this.repository.getSessions();
    const index = sessions.findIndex((session) => session.sessionId === sessionId);

    if (index > -1) {
      const currentSession = sessions[index];
      currentSession.status = sessionStatus.inactive;
      currentSession.startDateTime = undefined;
      sessions[index] = currentSession;
      this.repository.updateSessions(sessions);
      this.sessionNotifier.setSessions([...sessions]);
    }
  }

  private isInactive(sessionId: string): boolean {
    const session = this.repository.getSessions().find((item) => item.sessionId === sessionId);
    return session?.status === sessionStatus.inactive;
  }

  private sessionActivated(sessionId: string): void {
    const sessions = this.repository.getSessions();
    const index = sessions.findIndex((session) => session.sessionId === sessionId);

    if (index > -1) {
      const currentSession = sessions[index];
      currentSession.startDateTime = new Date().toISOString();
      currentSession.status = sessionStatus.active;
      sessions[index] = currentSession;
      this.repository.updateSessions(sessions);
      this.sessionNotifier.setSessions([...sessions]);
    }
  }

  private sessionLoading(sessionId: string): void {
    const sessions = this.repository.getSessions();
    const index = sessions.findIndex((session) => session.sessionId === sessionId);

    if (index > -1) {
      const currentSession = sessions[index];
      currentSession.status = sessionStatus.pending;
      sessions[index] = currentSession;
      this.repository.updateSessions(sessions);
      this.sessionNotifier.setSessions([...sessions]);
    }
  }

  private sessionError(sessionId: string, error: unknown): never {
    this.sessionDeactivated(sessionId);
    throw error;
  }

  private async applyConfigProfileCommand(sessionId: string): Promise<void> {
    const session = this.repository.getSessionById(sessionId) as Session & { profileId?: string };
    const command = `leapp session generate ${sessionId}`;
    const profileName = this.repository.getProfileName(session.profileId ?? "");
    const profile = `profile ${profileName}`;
    const credentialProcess: Record<string, { credential_process: string; region: string }> = {};

    credentialProcess[profile] = {
      credential_process: command,
      region: session.region,
    };

    await this.fileService.iniWriteSync(this.awsCoreService.awsConfigPath(), credentialProcess);
  }

  private async deApplyConfigProfileCommand(sessionId: string): Promise<void> {
    const session = this.repository.getSessionById(sessionId) as Session & { profileId?: string };
    const profileName = this.repository.getProfileName(session.profileId ?? "");
    const profile = `profile ${profileName}`;
    const credentialProcess = await this.fileService.iniParseSync(this.awsCoreService.awsConfigPath());
    delete credentialProcess[profile];
    await this.fileService.replaceWriteSync(this.awsCoreService.awsConfigPath(), credentialProcess);
  }

  private getProfileId(sessionId: string): string | undefined {
    const session = this.repository.getSessionById(sessionId) as Session & { profileId?: string };
    return session.profileId;
  }

  private hasOtherPendingSessionWithSameProfile(sessionId: string): boolean {
    const profileId = this.getProfileId(sessionId);
    const pendingSessions = this.repository.listPending();

    return pendingSessions.some((session) => {
      const pendingProfileId = (session as Session & { profileId?: string }).profileId;
      return pendingProfileId === profileId && session.sessionId !== sessionId;
    });
  }

  private async stopActiveSessionsWithSameProfile(sessionId: string): Promise<void> {
    const profileId = this.getProfileId(sessionId);
    const activeSessions = this.repository.listActive();

    for (const session of activeSessions) {
      const activeProfileId = (session as Session & { profileId?: string }).profileId;
      if (activeProfileId === profileId && session.sessionId !== sessionId) {
        await this.stop(session.sessionId);
      }
    }
  }
}

function isAwsSessionType(type: Session["type"]): boolean {
  return (
    type === sessionType.awsIamUser ||
    type === sessionType.awsIamRoleFederated ||
    type === sessionType.awsIamRoleChained ||
    type === sessionType.awsSsoRole
  );
}

export function createSessionActionController({
  behaviouralSubjectService,
  repository,
  fileService,
  nativeService,
  logService,
}: {
  behaviouralSubjectService: BehaviouralSubjectService;
  repository: Repository;
  fileService: FileService;
  nativeService: INativeService;
  logService: LogService;
}): SessionActionController {
  const awsCoreService = new AwsCoreService(createAwsHttpHandler(), nativeService, logService);
  const credentialFileServices = createAwsCredentialFileServices({
    behaviouralSubjectService,
    repository,
    fileService,
    nativeService,
    logService,
    awsCoreService,
  });
  const awsSessionService = new DesktopAwsSessionService(
    behaviouralSubjectService,
    repository,
    awsCoreService,
    fileService,
    credentialFileServices
  );

  const getSupport = (session: Session): SessionActionSupport => {
    if (session.type === sessionType.localstack) {
      return {
        canStart: false,
        startReason: "LocalStack is out of scope for the current v2 target.",
        canStop: false,
        stopReason: "LocalStack is out of scope for the current v2 target.",
        canRefresh: false,
        refreshReason: "LocalStack is out of scope for the current v2 target.",
      };
    }

    if (isAwsSessionType(session.type)) {
      return credentialFileServices.getSupport(session);
    }

    if (session.type === sessionType.azure) {
      return {
        canStart: false,
        startReason: "AWS is the active focus right now. Azure lifecycle actions wait for a later slice.",
        canStop: false,
        stopReason: "AWS is the active focus right now. Azure lifecycle actions wait for a later slice.",
        canRefresh: false,
        refreshReason: "AWS is the active focus right now. Azure lifecycle actions wait for a later slice.",
      };
    }

    return {
      canStart: false,
      startReason: "This session type is not wired yet in the React dashboard.",
      canStop: false,
      stopReason: "This session type is not wired yet in the React dashboard.",
      canRefresh: false,
      refreshReason: "This session type is not wired yet in the React dashboard.",
    };
  };

  const getService = (session: Session) => {
    if (isAwsSessionType(session.type)) {
      return awsSessionService;
    }

    return null;
  };

  const run = async (sessionId: string, action: "start" | "stop" | "refresh") => {
    const session = repository.getSessionById(sessionId);
    const support = getSupport(session);

    if (action === "start" && !support.canStart) {
      throw new Error(support.startReason ?? "Start is not available for this session.");
    }

    if (action === "stop" && !support.canStop) {
      throw new Error(support.stopReason ?? "Stop is not available for this session.");
    }

    if (action === "refresh" && !support.canRefresh) {
      throw new Error(support.refreshReason ?? "Refresh is not available for this session.");
    }

    const service = getService(session);
    if (!service) {
      throw new Error("This session type is not wired yet in the React dashboard.");
    }

    if (action === "start") {
      await service.start(sessionId);
      return;
    }

    if (action === "stop") {
      await service.stop(sessionId);
      return;
    }

    await service.rotate(sessionId);
  };

  const getExecFile = (): ExecFileFn => {
    const execFile =
      (nativeService as any).requireModule?.("node:child_process")?.execFile ??
      (nativeService as any).requireModule?.("child_process")?.execFile;
    if (!execFile) throw new Error("child_process.execFile unavailable in v2 renderer.");
    return execFile as ExecFileFn;
  };

  return {
    getSupport,
    start(sessionId: string) {
      return run(sessionId, "start");
    },
    stop(sessionId: string) {
      return run(sessionId, "stop");
    },
    refresh(sessionId: string) {
      return run(sessionId, "refresh");
    },
    async generateCredentials(sessionId: string): Promise<AwsCredentialInfo> {
      const session = repository.getSessionById(sessionId);
      if (!isAwsSessionType(session.type)) {
        throw new Error("Credential generation is only available for AWS sessions.");
      }
      return awsSessionService.generateCredentialsProxy(sessionId);
    },
    async openWebConsole(sessionId: string): Promise<void> {
      const session = repository.getSessionById(sessionId);
      if (!isAwsSessionType(session.type)) {
        throw new Error("Web Console is only available for AWS sessions.");
      }

      const creds = await awsSessionService.generateCredentialsProxy(sessionId);
      const region = session.region || "us-east-1";
      const isGov = region.startsWith("us-gov-");
      const signInBase = isGov
        ? "https://us-east-1.signin.amazonaws-us-gov.com"
        : "https://us-east-1.signin.aws.amazon.com";
      const consoleHome = isGov
        ? `https://console.amazonaws-us-gov.com/console/home?region=${region}`
        : `https://${region}.console.aws.amazon.com/console/home?region=${region}`;

      const sessionJson = JSON.stringify({
        sessionId: creds.sessionToken.aws_access_key_id,
        sessionKey: creds.sessionToken.aws_secret_access_key,
        sessionToken: creds.sessionToken.aws_session_token,
      });
      const tokenRes = await (nativeService as any).fetch(
        `${signInBase}/federation?Action=getSigninToken&sessionDuration=43200&Session=${encodeURIComponent(sessionJson)}`
      );
      const { SigninToken } = (await tokenRes.json()) as { SigninToken: string };

      const loginUrl = new URL(`${signInBase}/federation`);
      loginUrl.searchParams.set("Action", "login");
      loginUrl.searchParams.set("Issuer", "Leapp");
      loginUrl.searchParams.set("Destination", consoleHome);
      loginUrl.searchParams.set("SigninToken", SigninToken);

      const finalUrl = new URL(`${signInBase}/oauth`);
      finalUrl.searchParams.set("Action", "logout");
      finalUrl.searchParams.set("redirect_uri", loginUrl.toString());

      await openUrlInExternalBrowser(nativeService, getExecFile(), finalUrl.toString());
    },
    async deleteSession(sessionId: string): Promise<void> {
      const session = repository.getSessionById(sessionId);
      const service = getService(session);
      if (service) {
        await service.delete(sessionId);
      } else {
        repository.deleteSession(sessionId);
        behaviouralSubjectService.setSessions(repository.getSessions());
      }
    },
    async updateSession(sessionId: string, params: SessionUpdateParams): Promise<void> {
      const session = repository.getSessionById(sessionId);
      const service = getService(session);
      if (service) {
        await service.update(sessionId, params as any);
      } else {
        const updated = { ...session, ...params };
        repository.updateSession(sessionId, updated as Session);
        behaviouralSubjectService.setSessions(repository.getSessions());
      }
    },
    async duplicateSession(sessionId: string): Promise<void> {
      const session = repository.getSessionById(sessionId);
      const service = getService(session);
      if (service) {
        await service.duplicate(sessionId);
      } else {
        const newId = Math.random().toString(36).slice(2, 18);
        const copy = { ...session, sessionId: newId, sessionName: session.sessionName + " (copy)", status: 0, startDateTime: undefined } as Session;
        repository.addSession(copy);
        behaviouralSubjectService.setSessions(repository.getSessions());
      }
    },
  };
}

// ── Integration controller ──────────────────────────────────────────────────

export type IntegrationSnapshot = {
  id: string;
  alias: string;
  type: string;
  isOnline: boolean;
  region?: string;
  portalUrl?: string;
  accessTokenExpiration?: string;
};

export type IntegrationController = {
  syncIntegration: (integrationId: string) => Promise<{ added: number; deleted: number }>;
  logoutIntegration: (integrationId: string) => Promise<void>;
  createIntegration: (params: { alias: string; portalUrl: string; region: string }) => Promise<void>;
  deleteIntegration: (integrationId: string) => Promise<void>;
};

export function createIntegrationController({
  behaviouralSubjectService,
  repository,
  fileService,
  nativeService,
  logService,
}: {
  behaviouralSubjectService: BehaviouralSubjectService;
  repository: Repository;
  fileService: FileService;
  nativeService: INativeService;
  logService: LogService;
}): IntegrationController {
  // Lazy-initialize all required services
  let integrationService: import("../../../core/src/services/integration/aws-sso-integration-service").AwsSsoIntegrationService | null = null;

  const getOrCreateIntegrationService = async () => {
    if (integrationService) return integrationService;

    const { AwsSsoIntegrationService } = await import("../../../core/src/services/integration/aws-sso-integration-service");

    const execFile: ExecFileFn =
      (nativeService as any).requireModule?.("node:child_process")?.execFile ??
      (nativeService as any).requireModule?.("child_process")?.execFile;

    if (!execFile) throw new Error("child_process.execFile unavailable in integration controller.");

    const awsCoreService = new AwsCoreService(createAwsHttpHandler(), nativeService, logService);
    const keychainService = new DesktopKeychainBridge(nativeService as any, execFile);
    const verificationWindowService = createAwsSsoVerificationWindowService(nativeService, execFile);
    const awsSsoOidcService = new AwsSsoOidcService(verificationWindowService as any, repository, true);

    const ssoRoleService = new AwsSsoRoleService(
      behaviouralSubjectService,
      repository,
      fileService,
      keychainService as any,
      awsCoreService,
      nativeService,
      awsSsoOidcService
    );

    // Minimal SessionFactory — only SSO sessions are created/deleted during sync
    const sessionFactory = {
      getSessionService(type: string) {
        if (type === sessionType.awsSsoRole) return ssoRoleService;
        throw new Error(`Integration controller: unsupported session type ${type}`);
      },
    } as any;

    const notifyIntegrations = () => {
      behaviouralSubjectService.setIntegrations([
        ...repository.listAwsSsoIntegrations(),
        ...repository.listAzureIntegrations(),
      ]);
    };

    integrationService = new AwsSsoIntegrationService(
      repository,
      keychainService as any,
      behaviouralSubjectService,
      nativeService,
      sessionFactory,
      awsSsoOidcService,
      ssoRoleService
    );

    return integrationService;
  };

  const notifyAll = () => {
    behaviouralSubjectService.setIntegrations([
      ...repository.listAwsSsoIntegrations(),
      ...repository.listAzureIntegrations(),
    ]);
    behaviouralSubjectService.setSessions(repository.getSessions());
  };

  return {
    async syncIntegration(integrationId: string) {
      const svc = await getOrCreateIntegrationService();
      const result = await svc.syncSessions(integrationId);
      notifyAll();
      return { added: result.sessionsAdded ?? 0, deleted: result.sessionsDeleted ?? 0 };
    },
    async logoutIntegration(integrationId: string) {
      const svc = await getOrCreateIntegrationService();
      await svc.logout(integrationId);
      notifyAll();
    },
    async createIntegration(params: { alias: string; portalUrl: string; region: string }) {
      const svc = await getOrCreateIntegrationService();
      await svc.createIntegration({ alias: params.alias, portalUrl: params.portalUrl, region: params.region, browserOpening: constants.inApp });
      notifyAll();
    },
    async deleteIntegration(integrationId: string) {
      const svc = await getOrCreateIntegrationService();
      await svc.deleteIntegration(integrationId);
      notifyAll();
    },
  };
}