import { sendEmail, verifyMailConnection } from '../config/mail.js';

const recipient = process.argv[2] || process.env.TEST_EMAIL;

try {
  await verifyMailConnection();
  console.log('SMTP login works');
  if (recipient) {
    await sendEmail({
      to: recipient,
      subject: 'BaadFaad mail smoke test',
      text: 'This is a backend smoke test email from BaadFaad.',
    });
    console.log('Email sent');
  } else {
    console.log('Pass an address to send a test email: npm run mail:test -- you@example.com');
  }
  process.exit(0);
} catch (error) {
  console.error(`Mail test failed: ${error?.message || error}${error?.code ? ` (${error.code})` : ''}`);
  process.exit(1);
}
