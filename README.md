# jbbyers.com

The source code and AWS infrastructure behind [jbbyers.com](https://jbbyers.com). Pushing to `main` publishes the site.

```mermaid
flowchart LR
  push["git push (main)"] --> gha["GitHub Actions"]
  gha -- "OIDC: short-lived role, no stored keys" --> s3[("S3 bucket<br/>private, versioned")]
  gha -- "cache refresh" --> cf
  visitor["Visitor"] --> dns["Cloudflare DNS<br/>(DNS only)"] --> cf["CloudFront<br/>HTTPS, security headers,<br/>www redirect"]
  cf -- "Origin Access Control" --> s3
  acm["ACM certificate<br/>us-east-1"] -.-> cf
```

## What's here

| Path | What it is |
| --- | --- |
| `site/` | The website: `index.html`, `404.html`, `assets/` |
| `infra/template.yaml` | CloudFormation for the bucket, CloudFront, headers, edge function and deploy role |
| `scripts/deploy.sh` | One-command setup and update, run from AWS CloudShell |
| `scripts/publish.sh` | Uploads `site/` and refreshes the cache (used by the script and by Actions) |
| `.github/workflows/deploy.yml` | Publishes on every push to `main` that touches the site |

## How it's locked down

- **Private bucket.** Nobody can read S3 directly. Only this one CloudFront distribution can, through Origin Access Control and a source-ARN condition. Plain-HTTP requests to the bucket are denied.
- **No AWS keys in GitHub.** Actions signs in with OIDC. The role only trusts `main` of this repo, and it can only write this bucket, refresh this distribution's cache and read this stack's outputs. It cannot change infrastructure.
- **Security headers on every response.** HSTS, a strict Content Security Policy (no inline scripts), `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy.
- **Pinned actions.** Third-party actions are pinned to commit SHAs, and Dependabot proposes updates.
- **Easy to roll back.** The bucket keeps 30 days of old versions. A `git revert` is the normal way back.
- **The domain stays portable.** It's registered and resolved at Cloudflare, with DNS-only records pointing at CloudFront. Changing hosts is a DNS edit.

## First-time setup

Use a personal AWS account. In AWS CloudShell:

```bash
git clone https://github.com/jbyers3/jbbyers-site.git ~/jbbyers-site
bash ~/jbbyers-site/scripts/deploy.sh
```

1. The first run builds everything, uploads the site and prints a CloudFront test link. It also prints two certificate records. To put the stack in a region other than us-east-1, run it as `SITE_REGION=us-east-2 bash ~/jbbyers-site/scripts/deploy.sh`, and add a repository variable `SITE_REGION` with the same value. The certificate always stays in us-east-1, because that's where CloudFront requires it.
2. Add those records in Cloudflare DNS as **CNAME, DNS only**, and leave them there permanently, because AWS uses them to renew the certificate.
3. Once the certificate is issued (usually within 5 to 30 minutes), run the script again. It attaches the domain and prints the final DNS change.
4. Make the DNS change in Cloudflare, and remove the old Worker route.
5. Add the printed role ARN as a repository secret named `AWS_DEPLOY_ROLE_ARN` (Settings → Secrets and variables → Actions).

## Day to day

Edit files in `site/` and push to `main`. The site updates in about a minute.

To preview locally:

```bash
python3 -m http.server -d site 8080   # then open http://localhost:8080
```

To change the infrastructure, edit `infra/template.yaml`, then run this in CloudShell:

```bash
cd ~/jbbyers-site && git pull && bash scripts/deploy.sh
```

## The lab (`/lab`)

A live demo of [Miru](https://github.com/jbyers3/miru), [Shiru](https://github.com/jbyers3/shiru) and [Hakaru](https://github.com/jbyers3/hakaru):

- **Miru, live.** Miru's collector writes a sanitized snapshot of its synthetic demo readings to `lab/data/miru.json` in this site's bucket after every run (every 5 minutes). The page reads it. If it's missing, the page falls back to `lab/data/sample.json`. `publish.sh` never deletes the snapshot.
- **Work an incident.** `lab/data/shiru-incidents.json` holds Shiru's offline-model analyses of three synthetic incidents. Rebuild it with `PYTHONPATH=path/to/shiru python3 tools/build_lab_incidents.py`. The page never calls an AI service.
- **Weigh it.** `lab/data/hakaru-weighings.json` holds Hakaru's offline investigators weighing Shiru's analyses of the same three incidents. Rebuild it with `PYTHONPATH=path/to/shiru:path/to/hakaru:tools python3 tools/build_lab_weighings.py`.

To connect Miru, deploy it with the site bucket as its snapshot target (from CloudShell):

```bash
SITE_BUCKET=$(aws cloudformation describe-stacks --stack-name jbbyers-site --region us-east-2 \
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
SNAPSHOT_BUCKET=$SITE_BUCKET bash ~/miru/scripts/deploy-cloudshell.sh
```

## Cost

At personal-site traffic, CloudFront stays inside its always-free monthly allowance, and S3 storage costs pennies. If your account qualifies, you can also attach CloudFront's Free flat-rate plan in the CloudFront console.

## Tearing it down

1. Empty the bucket: S3 console → bucket → **Empty**. This also removes old versions.
2. Delete the stack:

   ```bash
   aws cloudformation delete-stack --stack-name jbbyers-site --region us-east-1
   ```

The certificate and the GitHub OIDC provider are kept on purpose. Delete them in ACM and IAM if you no longer need them.
