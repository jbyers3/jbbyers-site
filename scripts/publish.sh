#!/usr/bin/env bash
# Uploads site/ to the bucket and clears the CloudFront cache.
# Used by deploy.sh (CloudShell) and by the GitHub Actions workflow.
set -euo pipefail

STACK="${STACK:-jbbyers-site}"
REGION="${SITE_REGION:-us-east-1}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

out() {
  aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

BUCKET="${BUCKET:-$(out BucketName)}"
DIST_ID="${DIST_ID:-$(out DistributionId)}"

# Everything except HTML: browsers may keep it for a day. lab/data/miru.json is
# written by Miru after each run, so a publish must never delete it.
aws s3 sync "$ROOT/site/" "s3://$BUCKET/" --region "$REGION" --delete --only-show-errors \
  --exclude "*.html" --exclude "lab/data/miru.json" \
  --cache-control "public, max-age=86400"

# HTML: browsers re-check every visit; the edge keeps it until the next deploy.
aws s3 sync "$ROOT/site/" "s3://$BUCKET/" --region "$REGION" --delete --only-show-errors \
  --exclude "*" --include "*.html" \
  --content-type "text/html; charset=utf-8" \
  --cache-control "public, max-age=0, s-maxage=86400, must-revalidate"

INV=$(aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" \
  --query "Invalidation.Id" --output text)
echo "Uploaded site/ and started cache refresh ($INV). Live in about a minute."
