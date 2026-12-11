import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import nodemailer from 'nodemailer';

// Gmail account that sends the notification, and where it goes.
// `firebase deploy --only functions` asks for these the first time and saves
// them in functions/.env.<projectId>.
const GMAIL_USER = defineString('GMAIL_USER', {
  description: 'Gmail address that sends feedback notifications',
});
const FEEDBACK_NOTIFY_TO = defineString('FEEDBACK_NOTIFY_TO', {
  description: 'Where feedback notifications are delivered (can be the same Gmail)',
});
// A Gmail "app password" (needs 2-Step Verification), stored in Secret Manager:
//   firebase functions:secrets:set GMAIL_APP_PASSWORD
const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');

const TYPE_LABELS = { comment: '💬 Comment', feature: '💡 Feature request', bug: '🐞 Bug report' };

const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Emails each new Firestore `feedback` document to the app owner. */
export const emailFeedback = onDocumentCreated(
  { document: 'feedback/{feedbackId}', secrets: [GMAIL_APP_PASSWORD], retry: false },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;

    const label = TYPE_LABELS[data.type] ?? data.type;
    const preview = data.message.replace(/\s+/g, ' ').slice(0, 60);
    const createdAt = data.createdAt?.toDate?.().toISOString() ?? new Date().toISOString();
    const contact = data.contact || '(not given)';
    const consoleUrl = `https://console.firebase.google.com/project/${process.env.GCLOUD_PROJECT}/firestore/data/~2Ffeedback~2F${event.params.feedbackId}`;

    const details = [
      ['Type', label],
      ['Contact', contact],
      ['Language', data.language],
      ['Date', createdAt],
      ['Page', data.url],
      ['Device', data.userAgent],
      ['User id', data.uid],
    ];

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: GMAIL_USER.value(), pass: GMAIL_APP_PASSWORD.value() },
    });

    await transporter.sendMail({
      from: `AuralMood feedback <${GMAIL_USER.value()}>`,
      to: FEEDBACK_NOTIFY_TO.value(),
      // Reply straight to the person when they left a valid-looking email.
      replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact) ? data.contact : undefined,
      subject: `[AuralMood] ${label}: ${preview}`,
      text: `${data.message}\n\n${details.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${consoleUrl}`,
      html: `
        <p style="white-space:pre-wrap;font-size:15px">${escapeHtml(data.message)}</p>
        <table style="font-size:13px;color:#555;border-collapse:collapse">
          ${details.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0"><b>${k}</b></td><td>${escapeHtml(v)}</td></tr>`).join('')}
        </table>
        <p style="font-size:13px"><a href="${consoleUrl}">Open in Firebase console</a></p>`,
    });

    logger.info('Feedback email sent', { feedbackId: event.params.feedbackId, type: data.type });
  }
);
