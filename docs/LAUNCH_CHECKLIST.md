# Launch checklist

These items need your accounts, legal entity or expert review. They can't be done in code.

## Must do before inviting the public
- [ ] Neon database created; Render + Vercel deployed per `DEPLOYMENT.md`; `/readyz` green
- [ ] Production secrets generated fresh (never reuse dev keys); `COOKIE_SECURE=true`
- [ ] SMTP with a verified sending domain (SPF, DKIM, DMARC) so verification emails don't land in spam
- [ ] Privacy Policy & Terms: fill in legal entity, address, **Grievance Officer**, jurisdiction; **lawyer review** (DPDP Act 2023 / Rules 2025)
- [ ] Dietitian review of the food catalog and meal templates
- [ ] Hindi copy reviewed by a native editor
- [ ] Move the API off Render's free instance (sleeps after 15 min idle) or accept ~1 min cold starts
- [ ] Database backups scheduled (`pg_dump`) and a restore tested
- [ ] Uptime monitoring on `/readyz` and an error alert (e.g. Better Stack, Sentry)
- [ ] `security@` inbox

## Optional at launch
- [ ] Google OAuth client ID
- [ ] MSG91 DLT template → enable phone OTP
- [ ] Custom domain
- [ ] Independent penetration test before scaling

## Later (paid tier, when you choose)
Billing would live in a new `billing` service behind the gateway (Razorpay for India). The architecture already isolates it; nothing in the current services needs to change.
