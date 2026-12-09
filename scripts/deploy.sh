#!/usr/bin/env bash
# Stands up (or updates) jbbyers.com on AWS. Run it from CloudShell.
# Safe to run again: each run picks up where the last one left off.
#
#   bash ~/jbbyers-site/scripts/deploy.sh
#   SITE_REGION=us-east-2 bash ~/jbbyers-site/scripts/deploy.sh   # stack in another region
set -euo pipefail

DOMAIN="${DOMAIN:-jbbyers.com}"
REPO="${GITHUB_REPO:-jbyers3/jbbyers-site}"
STACK="${STACK:-jbbyers-site}"
REGION="${SITE_REGION:-us-east-1}"   # where the stack and bucket live
CERT_REGION=us-east-1                # CloudFront only takes certificates from us-east-1
export STACK SITE_REGION="$REGION"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

say() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
out() {
  aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# ---------- 1. HTTPS certificate ----------
say "Certificate for $DOMAIN and www.$DOMAIN"
CERT=$(aws acm list-certificates --region "$CERT_REGION" \
  --certificate-statuses PENDING_VALIDATION ISSUED \
  --query "CertificateSummaryList[?DomainName=='$DOMAIN'].CertificateArn | [0]" --output text)
if [ -z "$CERT" ] || [ "$CERT" = "None" ]; then
  CERT=$(aws acm request-certificate --region "$CERT_REGION" \
    --domain-name "$DOMAIN" --subject-alternative-names "www.$DOMAIN" \
    --validation-method DNS --idempotency-token jbbyerssite \
    --query CertificateArn --output text)
  echo "Requested a new certificate."
fi

RECORDS=""
for _ in $(seq 1 20); do
  RECORDS=$(aws acm describe-certificate --certificate-arn "$CERT" --region "$CERT_REGION" \
    --query "Certificate.DomainValidationOptions[?ResourceRecord].ResourceRecord.[Name,Value]" \
    --output text | sort -u)
  [ -n "$RECORDS" ] && break
  sleep 3
done
STATUS=$(aws acm describe-certificate --certificate-arn "$CERT" --region "$CERT_REGION" \
  --query Certificate.Status --output text)
echo "Status: $STATUS"
CERT_PARAM=none
[ "$STATUS" = "ISSUED" ] && CERT_PARAM="$CERT"

# ---------- 2. GitHub sign-in provider: create it only if the account lacks one ----------
STACK_STATUS=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].StackStatus" --output text 2>/dev/null || echo NONE)
if [ "$STACK_STATUS" = "ROLLBACK_COMPLETE" ]; then
  say "Clearing a failed first attempt"
  aws cloudformation delete-stack --stack-name "$STACK" --region "$REGION"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" --region "$REGION"
  STACK_STATUS=NONE
fi
if [ "$STACK_STATUS" != "NONE" ]; then
  CREATE_OIDC=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].Parameters[?ParameterKey=='CreateOidcProvider'].ParameterValue" --output text)
else
  PROVIDERS=$(aws iam list-open-id-connect-providers \
    --query "OpenIDConnectProviderList[].Arn" --output text | tr '\t' '\n')
  if grep -q 'token.actions.githubusercontent.com$' <<< "$PROVIDERS"; then
    CREATE_OIDC=false
  else
    CREATE_OIDC=true
  fi
fi

# ---------- 3. GitHub repo IDs (newer GitHub login tokens include them) ----------
OWNER_ID=""; REPO_ID=""
read -r OWNER_ID REPO_ID < <(curl -fsS "https://api.github.com/repos/$REPO" \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d["owner"]["id"], d["id"])') || true
if [ -z "$REPO_ID" ]; then
  echo "Couldn't look up $REPO on GitHub. Check that it exists and is public." >&2
  exit 1
fi

# ---------- 4. Infrastructure ----------
say "Deploying stack $STACK in $REGION (first run takes about 5 minutes)"
aws cloudformation deploy --region "$REGION" --stack-name "$STACK" \
  --template-file "$ROOT/infra/template.yaml" \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  --parameter-overrides \
    DomainName="$DOMAIN" CertificateArn="$CERT_PARAM" \
    GitHubRepo="$REPO" GitHubOwnerId="$OWNER_ID" GitHubRepoId="$REPO_ID" \
    CreateOidcProvider="$CREATE_OIDC"

# ---------- 5. Content ----------
say "Uploading the site"
bash "$ROOT/scripts/publish.sh"

# ---------- 6. What's next ----------
DIST=$(out DistributionDomain)
ROLE=$(out DeployRoleArn)

say "Done"
echo "Test it now:  https://$DIST"

if [ "$STATUS" != "ISSUED" ]; then
  echo
  echo "NEXT: in Cloudflare > $DOMAIN > DNS, add these records."
  echo "      Type CNAME, Proxy status DNS only (grey cloud). Leave them there for good;"
  echo "      AWS uses them to renew the certificate."
  echo
  while read -r name value; do
    [ -z "$name" ] && continue
    printf '  Name:   %s\n  Target: %s\n\n' "${name%.}" "${value%.}"
  done <<< "$RECORDS"
  echo "Then run this script again. It attaches $DOMAIN once the certificate shows ISSUED"
  echo "(usually 5 to 30 minutes after the records go in)."
elif grep -qi '^via:.*cloudfront' <<< "$(curl -sI --max-time 10 "https://$DOMAIN" || true)"; then
  echo "$DOMAIN is already served by CloudFront. Nothing else to do."
else
  echo
  echo "LAST STEP, in Cloudflare:"
  echo "  1. Workers & Pages > jbbyers > Settings > Domains & Routes:"
  echo "     remove $DOMAIN and www.$DOMAIN (keep the Worker itself for a week as a fallback)."
  echo "  2. $DOMAIN > DNS: delete any leftover A/AAAA/CNAME records for @ and www, then add"
  echo "     (Proxy status DNS only for both):"
  echo "       CNAME   @     $DIST"
  echo "       CNAME   www   $DIST"
  echo "  Leave MX and TXT records alone."
fi

echo
echo "GitHub deploys: in the jbbyers-site repo, Settings > Secrets and variables > Actions,"
echo "add a repository secret named AWS_DEPLOY_ROLE_ARN with this value:"
echo "  $ROLE"
if [ "$REGION" != "us-east-1" ]; then
  echo
  echo "Because the stack is in $REGION, also add a repository variable (Variables tab, same page)"
  echo "named SITE_REGION with the value: $REGION"
fi
