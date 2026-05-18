// Session creation form data — mirrors AccessMethod shapes from packages/core.
// Used by AddSessionModal to build the creation request.

export const AWS_REGIONS = [
  "us-east-1","us-east-2","us-west-1","us-west-2",
  "eu-west-1","eu-west-2","eu-west-3","eu-central-1","eu-north-1","eu-south-1",
  "ap-southeast-1","ap-southeast-2","ap-northeast-1","ap-northeast-2",
  "ap-south-1","ca-central-1","sa-east-1","af-south-1","me-south-1",
];

export const AZURE_LOCATIONS = [
  "eastus","westus","westeurope","northeurope","francecentral","uksouth",
  "germanywestcentral","switzerlandnorth","japaneast","southeastasia",
];

export type FieldType = "text" | "password" | "select" | "url" | "file" | "info";

export type AccessField = {
  id: string;
  label: string;
  required?: boolean;
  placeholder?: string;
  type: FieldType;
  options?: string[];
  default?: string;
  mono?: boolean;
  help?: string;
};

export type AccessMethod = {
  sessionType: string;
  label: string;
  creatable?: boolean;
  fields: AccessField[];
};

export type CreateSessionRequest = Record<string, string> & { type: string };

export const sessionTypeLabel: Record<string, string> = {
  awsIamRoleFederated: "IAM Role Federated",
  awsIamUser:          "IAM User",
  awsIamRoleChained:   "IAM Role Chained",
  awsSsoRole:          "AWS SSO Role",
  azure:               "Azure",
  google:              "Google Cloud",
  localstack:          "LocalStack",
};

export const providerOf = (t: string): string => {
  if (t.startsWith("aws")) return "aws";
  if (t === "azure") return "azure";
  if (t === "google") return "gcp";
  return "other";
};

export const accessMethods: Record<string, AccessMethod[]> = {
  aws: [
    {
      sessionType: "awsIamRoleFederated",
      label: "AWS IAM Role Federated",
      fields: [
        { id: "sessionName", label: "Session Alias",         required: true,  type: "text", placeholder: "e.g. prod-payments-admin" },
        { id: "region",      label: "Region",                required: true,  type: "select", options: AWS_REGIONS, default: "us-east-1" },
        { id: "roleArn",     label: "Role ARN",              required: true,  type: "text", placeholder: "arn:aws:iam::123456789012:role/MyRole", mono: true },
        { id: "idpUrl",      label: "SAML 2.0 URL",          required: true,  type: "url",  placeholder: "https://idp.example.com/saml" },
        { id: "idpArn",      label: "Identity Provider ARN", required: true,  type: "text", placeholder: "arn:aws:iam::123456789012:saml-provider/Okta", mono: true },
        { id: "profileId",   label: "Named profile",         required: false, type: "select", options: ["default"], default: "default" },
      ],
    },
    {
      sessionType: "awsIamUser",
      label: "AWS IAM User",
      fields: [
        { id: "sessionName", label: "Session Alias",   required: true,  type: "text", placeholder: "e.g. sandbox-personal" },
        { id: "region",      label: "Region",          required: true,  type: "select", options: AWS_REGIONS, default: "us-east-1" },
        { id: "accessKey",   label: "Access Key ID",   required: true,  type: "text", mono: true, placeholder: "AKIA…" },
        { id: "secretKey",   label: "Secret Access Key", required: true, type: "password", placeholder: "••••••••••" },
        { id: "mfaDevice",   label: "MFA Device",      required: false, type: "text", mono: true, placeholder: "arn:aws:iam::…:mfa/user (optional)" },
        { id: "profileId",   label: "Named profile",   required: false, type: "select", options: ["default"], default: "default" },
      ],
    },
    {
      sessionType: "awsIamRoleChained",
      label: "AWS IAM Role Chained",
      fields: [
        { id: "sessionName",   label: "Session Alias",   required: true,  type: "text", placeholder: "e.g. staging-billing" },
        { id: "region",        label: "Region",          required: true,  type: "select", options: AWS_REGIONS, default: "us-east-1" },
        { id: "roleArn",       label: "Role ARN",        required: true,  type: "text", mono: true, placeholder: "arn:aws:iam::…:role/…" },
        { id: "parentSession", label: "Assumer Session", required: true,  type: "select", options: [] },
        { id: "profileId",     label: "Named profile",   required: false, type: "select", options: ["default"], default: "default" },
      ],
    },
    {
      sessionType: "awsSsoRole",
      label: "AWS SSO Role",
      creatable: false,
      fields: [
        {
          id: "info", label: "", type: "info",
          help: "SSO sessions are imported from your AWS SSO integration. Configure an SSO integration first to discover and assign roles.",
        },
      ],
    },
  ],
  azure: [
    {
      sessionType: "azure",
      label: "Azure Subscription",
      fields: [
        { id: "sessionName",    label: "Session Alias",  required: true,  type: "text", placeholder: "e.g. azure-eu-prod" },
        { id: "region",         label: "Location",       required: true,  type: "select", options: AZURE_LOCATIONS, default: "westeurope" },
        { id: "subscriptionId", label: "Subscription ID", required: true,  type: "text", mono: true, placeholder: "00000000-0000-0000-0000-000000000000" },
        { id: "tenantId",       label: "Tenant ID",      required: true,  type: "text", mono: true, placeholder: "00000000-0000-0000-0000-000000000000" },
      ],
    },
  ],
  gcp: [
    {
      sessionType: "google",
      label: "Google Cloud (service account)",
      fields: [
        { id: "sessionName", label: "Session Alias",      required: true,  type: "text", placeholder: "e.g. gcp-analytics" },
        { id: "region",      label: "Region",             required: true,  type: "select", options: ["us-central1","europe-west1","asia-east1"], default: "us-central1" },
        { id: "projectId",   label: "Project ID",         required: true,  type: "text", mono: true, placeholder: "my-project-prod-1234" },
        { id: "keyFile",     label: "Service Account JSON", required: true, type: "file" },
      ],
    },
  ],
};

export type ProviderKey = "aws" | "azure" | "gcp";

export const providerMeta: Record<ProviderKey, { name: string; code: string; color: string; desc: string }> = {
  aws:   { name: "Amazon Web Services", code: "AWS",   color: "#ff9900", desc: "IAM Role Federated · IAM User · IAM Role Chained · SSO Role" },
  azure: { name: "Microsoft Azure",     code: "AZURE", color: "#4ab8ff", desc: "Subscription via service principal" },
  gcp:   { name: "Google Cloud",        code: "GCP",   color: "#ea4335", desc: "Project via service account JSON" },
};

export function buildCreateSessionRequest(
  provider: ProviderKey,
  sessionType: string,
  fieldValues: Record<string, string>
): CreateSessionRequest | null {
  const methods = accessMethods[provider] ?? [];
  const method = methods.find((m) => m.sessionType === sessionType);
  if (!method) return null;

  const req: CreateSessionRequest = { type: sessionType };
  for (const f of method.fields) {
    if (f.type === "info") continue;
    req[f.id] = fieldValues[f.id] ?? "";
  }
  return req;
}

export function validateFields(
  fields: AccessField[],
  values: Record<string, string>
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (f.type === "info") continue;
    if (f.required && !values[f.id]) {
      errors[f.id] = "Required";
    }
    if (f.id === "roleArn" && values[f.id] && !/^arn:aws:iam::\d{12}:role\//.test(values[f.id])) {
      errors[f.id] = "Must match arn:aws:iam::<account>:role/<name>";
    }
    if (f.id === "idpUrl" && values[f.id] && !/^https?:\/\//.test(values[f.id])) {
      errors[f.id] = "Must be a valid URL";
    }
  }
  return errors;
}
