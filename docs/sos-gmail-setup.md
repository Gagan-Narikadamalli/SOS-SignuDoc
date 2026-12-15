# SOS automatic Gmail delivery

Configure only on the SOS SignuDoc Vercel project, in Production environment variables:

- EMAIL_DRIVER=smtp
- SMTP_HOST=smtp.gmail.com
- SMTP_PORT=465
- SMTP_SECURE=true
- SMTP_USERNAME=your authorized Gmail address
- SMTP_PASSWORD=Google-generated app password (Sensitive; never commit)
- EMAIL_FROM=the same authorized Gmail address
- SOS_COMPLETION_EMAIL=the authorized mailbox designated to receive every fully signed PDF
- SMTP_MAX_MESSAGE_BYTES=26214400 (optional, conservative MIME message size)

Enable Google 2-Step Verification and create an app password if the account allows it. Redeploy, then send a test email from Organization settings. Send a dummy envelope to an address you control and sign it. Verify the signed PDF attachment and audit event for the designated mailbox. Gmail limits and SMTP connectivity still apply. Large files that exceed the configured size remain in the dashboard. The archive email is only sent when SMTP Gmail configuration is complete. Manual mode remains available. The final email is sent after signing is saved; an SMTP failure does not undo the signed PDF and must be checked in logs/dashboard. No OAuth or custom domain is required.
