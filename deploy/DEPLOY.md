# Deploying flutterer to AWS

Target architecture, all inside the free tier:

```
browser ──HTTPS──> EC2 t2.micro (Ubuntu 24.04)
                     nginx ──/────> /var/www/flutterer  (React bundle)
                           └─/api─> gunicorn (unix socket) ──> Django
                                                                │
                                          private subnet ───────┴──> RDS MySQL
```

Region: **us-west-2 (Oregon)**. Everything below assumes it. Resources are
region-scoped, so mixing regions means the EC2 instance cannot reach the
database.

---

## Cost situation (confirmed 2026-12-23)

This account is on the **credit-based free plan**, not the old 12-month free
tier: **$100 in credits, and the plan period ends in 62 days (~2027-02-23)**.
Free access ends at whichever comes first -- the period expiring or the
credits running out.

What that means in practice:

- Service-level Free Tier limits still apply (750 hours/month of a t2.micro,
  750 hours of db.t3.micro, and so on). Usage *above* those limits draws from
  the $100 credit balance.
- This stack is one small EC2 instance, one small RDS instance, two 20 GB
  volumes and one public IPv4 address. That sits inside or close to the Free
  Tier limits, so $100 across 62 days is comfortable. It is not a budget to be
  careless with: an accidental Multi-AZ RDS or a larger instance class burns
  it fast.
- **There is a deadline.** The deployment goes dark in late February
  regardless of credits. Deploy early, verify it, and capture evidence
  (screenshots, a short screen recording of the live site) while it is up.
- Once verified, consider tearing down (section 12) and redeploying from this
  runbook when you actually need the live link -- before an interview, say.
  A redeploy is roughly 30 minutes and stops the meter in between. Keeping
  the stack idle for two months spends credits for nothing.

Two costs that surprise people:

- **Public IPv4 addresses are billed** (~$0.005/hour, roughly $3.60/month)
  since February 2024. You need one.
- **An Elastic IP costs nothing while attached to a running instance** but is
  billed when unattached. Stopping the instance without releasing the IP means
  paying for it.

Anything below that is *not* Free Tier eligible is called out explicitly.
Section 1's budget alarm matters more on this plan than it would on the old
one: credits are finite, so set it before creating anything.

---

## 1. Account and IAM basics

Do all of this before creating resources. You are currently signed in as the
root user, which should not be used for daily work.

1. **Enable MFA on the root user.**
   Console → click your account name (top right) → *Security credentials* →
   *Multi-factor authentication (MFA)* → *Assign MFA device*. Use an
   authenticator app. Root with no MFA and a leaked password is total account
   compromise, including billing.

2. **Create an admin IAM user for yourself.**
   IAM → *Users* → *Create user*.
   - Name: `ivan-admin`
   - Check *Provide user access to the AWS Management Console*
   - Permissions: *Attach policies directly* → `AdministratorAccess`

   Then IAM → *Users* → `ivan-admin` → *Security credentials* → assign MFA to
   this user too.

   Sign out of root. **From here on, use `ivan-admin`.** Note the account-ID
   sign-in URL IAM shows you.

3. **Create an access key for the CLI** (for `ivan-admin`, not root).
   IAM → *Users* → `ivan-admin` → *Security credentials* → *Create access key*
   → *Command Line Interface (CLI)*.

   ```bash
   aws configure
   ```

   Enter the key, secret, `us-west-2`, and `json`. Verify:

   ```bash
   aws sts get-caller-identity
   ```

   The `Arn` in the output should end in `user/ivan-admin`. If it says `:root`,
   stop and reconfigure.

4. **Set a billing alarm.** This is the single most valuable ten minutes here.

   First enable billing alerts: *Billing and Cost Management* → *Billing
   preferences* → check *Receive AWS Free Tier alerts* and *Receive CloudWatch
   billing alerts*.

   Then create a zero-spend budget:

   ```bash
   aws budgets create-budget \
     --account-id "$(aws sts get-caller-identity --query Account --output text)" \
     --budget '{"BudgetName":"flutterer-zero-spend","BudgetLimit":{"Amount":"5","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
     --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":1,"ThresholdType":"ABSOLUTE_VALUE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"hoivan@stanford.edu"}]}]'
   ```

   This emails you the moment actual spend passes $1. Budgets themselves are
   free for the first two.

---

## 2. Networking and security groups

You will use the default VPC. Get its ID:

```bash
export VPC_ID=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
echo "$VPC_ID"
```

Create two security groups. The ordering matters: the database group
references the web group, so the web group must exist first.

```bash
export WEB_SG=$(aws ec2 create-security-group \
  --group-name flutterer-web \
  --description "flutterer web tier" \
  --vpc-id "$VPC_ID" \
  --query GroupId --output text)

export DB_SG=$(aws ec2 create-security-group \
  --group-name flutterer-db \
  --description "flutterer database tier" \
  --vpc-id "$VPC_ID" \
  --query GroupId --output text)

echo "WEB_SG=$WEB_SG  DB_SG=$DB_SG"
```

Open HTTP and HTTPS to the world, and SSH to **your IP only**:

```bash
export MY_IP=$(curl -s https://checkip.amazonaws.com)

aws ec2 authorize-security-group-ingress --group-id "$WEB_SG" --protocol tcp --port 80 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id "$WEB_SG" --protocol tcp --port 443 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id "$WEB_SG" --protocol tcp --port 22 --cidr "${MY_IP}/32"
```

Now the important one. MySQL is reachable **only** from the web security
group, referenced by group ID rather than by IP range:

```bash
aws ec2 authorize-security-group-ingress \
  --group-id "$DB_SG" \
  --protocol tcp --port 3306 \
  --source-group "$WEB_SG"
```

This is the part worth being able to explain. A CIDR rule grants access to an
address range; a source-group rule grants access to *whatever instances are in
that group*, regardless of their IPs. The EC2 instance's public IP can change
on stop/start and the rule keeps working, and nothing outside the group can
reach port 3306 even from inside the VPC.

If your SSH stops working later, your home IP changed. Re-run the port 22
command with the new value and revoke the stale rule.

---

## 3. RDS MySQL

Free tier: 750 hours/month of `db.t3.micro` (or `db.t4g.micro`), 20 GB of
gp2/gp3 storage, 20 GB of backups.

Generate and save a password first — you cannot retrieve it later:

```bash
export DB_PASSWORD=$(python3 -c "import secrets;print(secrets.token_urlsafe(24))")
echo "SAVE THIS: $DB_PASSWORD"
```

```bash
aws rds create-db-instance \
  --db-instance-identifier flutterer-db \
  --db-instance-class db.t3.micro \
  --engine mysql \
  --master-username flutterer_admin \
  --master-user-password "$DB_PASSWORD" \
  --allocated-storage 20 \
  --storage-type gp3 \
  --db-name flutterer \
  --vpc-security-group-ids "$DB_SG" \
  --db-subnet-group-name flutterer-db-subnets \
  --no-publicly-accessible \
  --backup-retention-period 1 \
  --no-multi-az \
  --no-auto-minor-version-upgrade
```

`--no-publicly-accessible` is what you chose: the instance gets no public
endpoint at all. `--no-multi-az` matters — **Multi-AZ is not free tier** and
roughly doubles the cost.

`--backup-retention-period 1` rather than 7: the credit-based free plan caps
retention, and asking for 7 fails outright with `FreeTierRestrictionError`.
One day still gives a daily automated snapshot.

The default DB subnet group does not exist in an account that has never used
RDS, and `create-db-instance` fails with `DBSubnetGroupNotFoundFault`. Create
one first from the default VPC's subnets (it needs at least two availability
zones):

```bash
SUBNET_IDS=( $(aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC_ID --query 'Subnets[].SubnetId' --output text) )
aws rds create-db-subnet-group \
  --db-subnet-group-name flutterer-db-subnets \
  --db-subnet-group-description "flutterer default VPC subnets" \
  --subnet-ids "${SUBNET_IDS[@]}"
```

The array is not decoration. zsh does not word-split unquoted parameters, so
`--subnet-ids $SUBNET_IDS` passes every ID as one argument and fails. Expanding
`"${SUBNET_IDS[@]}"` splits correctly in both zsh and bash.

Note also that default-VPC subnets are *public* subnets. "Private" here means
`--no-publicly-accessible` (no public IP or DNS name) plus a security group
admitting only the web tier -- not a private-subnet-and-NAT architecture. The
internet cannot route to the database either way, but the mechanism is the
security group and the missing public IP, so do not describe it as a private
subnet.

Provisioning takes 5-10 minutes. Wait, then grab the endpoint:

```bash
aws rds wait db-instance-available --db-instance-identifier flutterer-db

export DB_HOST=$(aws rds describe-db-instances \
  --db-instance-identifier flutterer-db \
  --query 'DBInstances[0].Endpoint.Address' --output text)
echo "$DB_HOST"
```

### A gotcha to know about before it bites

`db.t3.micro` has 1 GB of RAM, and MySQL's default `max_connections` on RDS is
derived from memory — roughly 85 connections here. The Django config uses
`CONN_MAX_AGE = 60`, so **each gunicorn worker holds its own connection open
for 60 seconds**. Three workers is nothing. But if you ever raise the worker
count, the real ceiling is `workers x 1` persistent connection each, and
exhausting `max_connections` surfaces as `OperationalError: (1040, 'Too many
connections')` — which looks like an application bug and is not one.

---

## 4. EC2 instance

Free tier: 750 hours/month of `t2.micro` in us-west-2. (`t3.micro` is the free
tier instance only in regions where `t2.micro` is unavailable — us-west-2 has
`t2.micro`, so use that.)

Create a key pair and lock down its permissions:

```bash
aws ec2 create-key-pair --key-name flutterer-key \
  --query KeyMaterial --output text > ~/.ssh/flutterer-key.pem
chmod 400 ~/.ssh/flutterer-key.pem
```

Find the current Ubuntu 24.04 AMI rather than hardcoding one:

```bash
export AMI_ID=$(aws ssm get-parameter \
  --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id \
  --query 'Parameter.Value' --output text)
echo "$AMI_ID"
```

```bash
export INSTANCE_ID=$(aws ec2 run-instances \
  --image-id "$AMI_ID" \
  --instance-type t3.micro \
  --key-name flutterer-key \
  --security-group-ids "$WEB_SG" \
  --credit-specification CpuCredits=standard \
  --metadata-options 'HttpTokens=required,HttpEndpoint=enabled' \
  --block-device-mappings '[{"DeviceName":"/dev/sda1","Ebs":{"VolumeSize":20,"VolumeType":"gp3","DeleteOnTermination":true}}]' \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=flutterer}]' \
  --query 'Instances[0].InstanceId' --output text)

aws ec2 wait instance-running --instance-ids "$INSTANCE_ID"

export EC2_IP=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
echo "EC2_IP=$EC2_IP"
```

The 20 GB root volume is within the 30 GB free tier allowance.

Your hostname, using nip.io (which resolves `1-2-3-4.nip.io` to `1.2.3.4` with
no signup):

```bash
export FLUTTERER_HOST="$(echo "$EC2_IP" | tr '.' '-').nip.io"
echo "$FLUTTERER_HOST"
```

Write these down somewhere outside the shell — `EC2_IP`, `FLUTTERER_HOST`,
`DB_HOST`, `DB_PASSWORD`. You need them in later steps and shell variables do
not survive a new terminal.

Confirm SSH works:

```bash
ssh -i ~/.ssh/flutterer-key.pem ubuntu@$EC2_IP 'echo connected; lsb_release -d'
```

---

## 5. Provision the instance

SSH in and install everything. `default-libmysqlclient-dev`, `pkg-config` and
`build-essential` are required to compile `mysqlclient`; without them pip fails
with a confusing `Cannot find mysql_config` error.

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y python3-venv python3-dev build-essential pkg-config \
  default-libmysqlclient-dev nginx git mysql-client-core-8.0
```

Confirm the instance can actually reach the database. Do this **now**, before
deploying code — it isolates a networking problem from an application one:

```bash
mysql -h YOUR_DB_HOST -u flutterer_admin -p -e 'SELECT VERSION();'
```

If this hangs, the security group rule is wrong. If it refuses, check that RDS
finished provisioning.

---

## 6. Deploy the code

On the instance:

```bash
git clone https://github.com/ivanlekangho/flutterer.git flutterer
cd flutterer/backend
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements-prod.txt
```

`requirements-prod.txt` is what pulls in `mysqlclient`, which is intentionally
absent from `requirements.txt` so local SQLite development does not need MySQL
headers.

Write the production environment file. Substitute your real values:

```bash
cat > /home/ubuntu/flutterer/backend/.env <<'ENVEOF'
DJANGO_SECRET_KEY=PASTE_A_FRESH_KEY
DJANGO_DEBUG=False
DJANGO_ALLOWED_HOSTS=YOUR_FLUTTERER_HOST,YOUR_EC2_IP
CORS_ALLOWED_ORIGINS=https://YOUR_FLUTTERER_HOST

DB_ENGINE=mysql
DB_NAME=flutterer
DB_USER=flutterer_admin
DB_PASSWORD=YOUR_DB_PASSWORD
DB_HOST=YOUR_DB_HOST
DB_PORT=3306
ENVEOF
chmod 600 /home/ubuntu/flutterer/backend/.env
```

Generate the secret key with:

```bash
python3 -c "import secrets;print(secrets.token_urlsafe(64))"
```

`CORS_ALLOWED_ORIGINS` is almost vestigial here: nginx serves the frontend from
the same origin as the API, so the browser never makes a cross-origin request.
It is set correctly anyway so that nothing breaks if you later split the
frontend onto a different host.

Migrate, collect static files, and create your admin user:

```bash
cd /home/ubuntu/flutterer/backend
.venv/bin/python manage.py check --deploy
.venv/bin/python manage.py migrate
.venv/bin/python manage.py collectstatic --no-input
.venv/bin/python manage.py createsuperuser
```

Run `check --deploy` *first*. If `DJANGO_ALLOWED_HOSTS` or the database
credentials are wrong, it tells you now rather than mid-migration.

Do **not** run `seed_demo` on production unless you want the demo accounts to
exist publicly with a known password.

### Build the frontend

Building on a `t2.micro` (1 GB RAM) can get the Node process OOM-killed. Two
options; the first is simpler and preferable.

**Build locally, copy the output up:**

```bash
cd frontend
npm run build
scp -i ~/.ssh/flutterer-key.pem -r dist/* ubuntu@$EC2_IP:/tmp/flutterer-dist/
```

Then on the instance:

```bash
sudo mkdir -p /var/www/flutterer
sudo cp -r /tmp/flutterer-dist/* /var/www/flutterer/
sudo chown -R www-data:www-data /var/www/flutterer
```

`npm run build` picks up `frontend/.env.production`, which sets
`VITE_API_URL=/api` — a relative URL, so the bundle works on any hostname
without a rebuild.

**Or build on the instance**, adding swap first so the OOM killer stays away:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 7. gunicorn under systemd

Copy both unit files from `deploy/` and start the socket:

```bash
sudo cp /home/ubuntu/flutterer/deploy/gunicorn.socket /etc/systemd/system/
sudo cp /home/ubuntu/flutterer/deploy/gunicorn.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now gunicorn.socket
```

Socket activation means systemd owns the socket and starts gunicorn on the
first request, so nginx never races a not-yet-started backend on boot.

Verify before touching nginx:

```bash
curl --unix-socket /run/gunicorn.sock http://localhost/api/posts/
```

A `401` with `{"detail":"Authentication credentials were not provided."}` is
**success** — the API is fail-closed, so an unauthenticated request should be
rejected. A connection error or `502` means gunicorn is not running:

```bash
sudo systemctl status gunicorn.service
sudo journalctl -u gunicorn -n 50 --no-pager
```

---

## 8. nginx

```bash
sudo cp /home/ubuntu/flutterer/deploy/nginx.conf /etc/nginx/sites-available/flutterer
sudo sed -i "s/FLUTTERER_HOST/$FLUTTERER_HOST/" /etc/nginx/sites-available/flutterer
sudo ln -sf /etc/nginx/sites-available/flutterer /etc/nginx/sites-enabled/flutterer
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Removing the `default` site matters — it also listens on port 80 and will win
some requests if left enabled.

nginx runs as `www-data` and needs traverse permission down to the static and
media directories:

```bash
sudo chmod o+x /home/ubuntu /home/ubuntu/flutterer /home/ubuntu/flutterer/backend
```

Without this, Django admin CSS and uploaded images 403 while the rest of the
site works — a genuinely confusing failure.

Now visit `http://YOUR_FLUTTERER_HOST`. You should get the login screen.

---

## 9. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d $FLUTTERER_HOST --agree-tos -m hoivan@stanford.edu --redirect
```

certbot edits your nginx config in place to add the TLS listener and the
HTTP→HTTPS redirect, then installs a renewal timer. Check it:

```bash
systemctl list-timers | grep certbot
sudo certbot renew --dry-run
```

**Only now** enable Django's own HTTPS enforcement. Append to `.env`:

```bash
SECURE_SSL_REDIRECT=True
SECURE_HSTS_SECONDS=31536000
```

```bash
sudo systemctl restart gunicorn.service
```

Both settings default to off in `settings.py` deliberately. Enabling HSTS
before a working certificate tells every browser to refuse HTTP to your host
for a year — including yours, and it is not easily undone.

---

## 10. Verify

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://$FLUTTERER_HOST/
curl -s -o /dev/null -w '%{http_code}\n' https://$FLUTTERER_HOST/api/posts/
curl -s -o /dev/null -w '%{http_code}\n' http://$FLUTTERER_HOST/
```

Expected: `200` for the app, `401` for the unauthenticated API, `301` for
plain HTTP.

Then, in a browser: register an account, post, like it, comment on it, follow
someone, and reload a deep link like `https://YOUR_HOST/u/yourname` to confirm
nginx's `try_files` fallback handles client-side routes.

To check concurrent sessions genuinely work, sign in as two different users in
two browser profiles and confirm each sees their own timeline and their own
like state on the same post.

---

## 11. Redeploying after a change

```bash
cd /home/ubuntu/flutterer && git pull
cd backend
.venv/bin/pip install -r requirements-prod.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py collectstatic --no-input
sudo systemctl restart gunicorn.service
```

For frontend changes, rebuild locally and re-copy `dist/`, then
`sudo systemctl reload nginx`.

---

## 12. Tearing it down

RDS and the public IPv4 address are the ongoing costs. To stop spending:

```bash
aws rds delete-db-instance --db-instance-identifier flutterer-db --skip-final-snapshot --delete-automated-backups
aws ec2 terminate-instances --instance-ids "$INSTANCE_ID"
```

Then confirm in *Billing → Free tier* that nothing is still accruing. Stopping
an EC2 instance does not stop EBS volume charges, and an RDS instance that is
merely *stopped* restarts itself after 7 days.
