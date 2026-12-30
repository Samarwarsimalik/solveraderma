import nodemailer from 'nodemailer';
import { renderEmail } from './emailTemplates.js';
import { Outbox, Product, User } from './models.js';
import { env, demo, fail, hasRealEmail, origin } from './core.js';

// ==========================================
// RESEND EMAIL API
// ==========================================

const resendEnabled = Boolean(
  env.RESEND_API_KEY && env.MAIL_FROM
);

// ==========================================
// SMTP FALLBACK
// ==========================================

const port = Number(env.SMTP_PORT || 587);

const smtp = env.SMTP_HOST && env.MAIL_FROM
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,

      auth: env.SMTP_USER
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS
          }
        : undefined,

      connectionTimeout: 8000,
      socketTimeout: 12000
    })
  : null;

// ==========================================
// CHECK EMAIL CONFIGURATION
// ==========================================

export const emailEnabled = () =>
  resendEnabled || Boolean(smtp) || demo;

// ==========================================
// SEND HTML EMAIL
// ==========================================

export async function sendEmail(
  to,
  subject,
  text,
  { template, data, replyTo, idempotencyKey } = {}
) {

  const html = renderEmail(
    subject,
    text,
    template,
    data
  );

  // Primary: Resend API
  if (resendEnabled) {

    try {

      const response = await fetch(
        'https://api.resend.com/emails',
        {
          method: 'POST',

          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',

            ...(idempotencyKey
              ? { 'Idempotency-Key': idempotencyKey }
              : {})
          },

          body: JSON.stringify({
            from: env.MAIL_FROM,
            to: [to],
            subject,
            text,
            html,

            ...(replyTo
              ? { reply_to: replyTo }
              : {})
          }),

          signal: AbortSignal.timeout(15000)
        }
      );

      const result = await response.json();

      if (!response.ok || !result.id) {

        console.error(
          'Resend email failed:',
          response.status
        );

        fail(
          502,
          'Email delivery failed. Try again later.'
        );
      }

      console.log('Email accepted by Resend:', result.id);

      return result;

    } catch (error) {

      console.error(
        'Resend email error:',
        error.name,
        error.code || ''
      );

      if (error.status) throw error;

      fail(
        502,
        'Email delivery failed. Try again later.'
      );
    }
  }

  // Fallback: Existing SMTP
  if (!smtp) {

    if (demo) return;

    fail(
      503,
      'Email delivery is not configured.'
    );
  }

  return await smtp.sendMail({
    from: env.MAIL_FROM,

    to: {
      address: to,
      name: ''
    },

    subject,
    text,
    html,

    ...(replyTo
      ? {
          replyTo: {
            address: replyTo,
            name: ''
          }
        }
      : {})
  });
}

// ==========================================
// SMS CONFIGURATION
// ==========================================

export const smsEnabled = () =>
  demo ||
  Boolean(
    env.TWILIO_ACCOUNT_SID &&
    env.TWILIO_AUTH_TOKEN &&
    env.TWILIO_FROM
  );

// ==========================================
// SEND TWILIO SMS
// ==========================================

export async function sendSms(
  to,
  code,
  purpose = 'verification'
) {

  if (
    !env.TWILIO_ACCOUNT_SID ||
    !env.TWILIO_AUTH_TOKEN ||
    !env.TWILIO_FROM
  ) {

    if (demo) return;

    fail(
      503,
      'SMS verification is not configured.'
    );
  }

  const sid = env.TWILIO_ACCOUNT_SID;

  const result = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',

      headers: {

        Authorization:
          'Basic ' +
          Buffer.from(
            sid + ':' + env.TWILIO_AUTH_TOKEN
          ).toString('base64')
      },

      body: new URLSearchParams({
        To: to,
        From: env.TWILIO_FROM,

        Body:
          `SolveraDerma ${purpose} code: ${code}. Expires in 10 minutes.\n\n@${new URL(origin).hostname} #${code}`
      }),

      signal: AbortSignal.timeout(12000)
    }
  );

  if (!result.ok) {

    fail(
      502,
      'SMS delivery failed. Try again later.'
    );
  }
}

// ==========================================
// ORDER EMAIL NOTIFICATIONS
// ==========================================

export async function notice(
  order,
  event,
  session
) {

  if (!hasRealEmail(order.email)) return;

  const ref = String(order._id)
    .slice(-8)
    .toUpperCase();

  const estimate = order.deliveryEstimate;

  const delivery =
    estimate &&
    order.fulfillment !== 'cancelled' &&
    !order.deliveredAt

      ? '\nExpected delivery: ' +
        estimate.from +
        (
          estimate.to !== estimate.from
            ? ' to ' + estimate.to
            : ''
        ) +
        ' (estimated).'

      : '';

  await Outbox.updateOne(
    {
      key: `${order._id}:${event}`
    },

    {
      $setOnInsert: {

        to: order.email,

        subject:
          `SolveraDerma · ${event.replaceAll('_', ' ')} · #${ref}`,

        text:
          `Order #${ref}: ${event.replaceAll('_', ' ')}.${delivery}\nView your order: ${process.env.APP_ORIGIN || 'http://localhost:4000'}/account/orders/${order._id}`,

        template: 'order',

        data: {
          id: String(order._id),
          ref,
          event,
          lines: order.lines || [],
          amounts: order.amounts,
          tracking: order.tracking,

          delivery: delivery
            ? estimate.from +
              (
                estimate.to !== estimate.from
                  ? ' to ' + estimate.to
                  : ''
              )
            : ''
        },

        attempts: 0,
        nextAt: new Date()
      }
    },

    {
      upsert: true,
      session
    }
  );
}

// ==========================================
// PROCESS EMAIL QUEUE
// ==========================================

let sending = false;

export async function processOutbox() {

  if (sending) return;

  sending = true;

  try {

    for (let i = 0; i < 10; i++) {

      const now = new Date();

      const leaseUntil = new Date(
        +now + 60000
      );

      const job = await Outbox.findOneAndUpdate(

        {
          sentAt: null,

          failed: {
            $ne: true
          },

          nextAt: {
            $lte: now
          },

          $or: [
            {
              leaseUntil: null
            },
            {
              leaseUntil: {
                $lte: now
              }
            }
          ]
        },

        {
          $set: {
            leaseUntil
          }
        },

        {
          returnDocument: 'after',
          sort: {
            nextAt: 1
          }
        }
      );

      if (!job) break;

      const filter = {
        _id: job._id,
        leaseUntil
      };

      try {

        if (
          hasRealEmail(job.to) &&
          (
            !job.marketing ||
            await User.exists({
              email: job.to,
              verified: true,
              marketing: true
            })
          )
        ) {

          await sendEmail(
            job.to,
            job.subject,
            job.text,
            {
              template: job.template,
              data: job.data,
              replyTo: job.replyTo,

              idempotencyKey:
                `solvera-email-${job._id}`
            }
          );
        }

        await Outbox.updateOne(
          filter,
          {
            $set: {
              sentAt: new Date(),

              simulated:
                !resendEnabled &&
                !smtp &&
                demo
            },

            $unset: {
              leaseUntil: ''
            }
          }
        );

      } catch (error) {

        console.error(
          'Email queue error:',
          error.name,
          error.code || ''
        );

        const attempts =
          (job.attempts || 0) + 1;

        await Outbox.updateOne(
          filter,
          {
            $set: {

              attempts,

              failed: attempts >= 10,

              nextAt: new Date(
                Date.now() +
                Math.min(
                  86400000,
                  30000 * 2 ** attempts
                )
              )
            },

            $unset: {
              leaseUntil: ''
            }
          }
        );
      }
    }

  } finally {

    sending = false;
  }
}

// ==========================================
// NEW PRODUCT EMAIL NOTIFICATIONS
// ==========================================

export async function publishProducts() {

  await Product.updateMany(

    {
      status: 'scheduled',

      publishAt: {
        $lte: new Date()
      }
    },

    {
      $set: {
        status: 'active'
      },

      $inc: {
        version: 1
      }
    }
  );

  const items = await Product.find({
    status: 'active',
    announcePending: true
  })
    .limit(10)
    .lean();

  for (const item of items) {

    const cursor = User.find(
      {
        verified: true,
        marketing: true
      },
      '_id email'
    )
      .lean()
      .cursor();

    let batch = [];

    for await (const user of cursor) {

      if (!hasRealEmail(user.email)) {
        continue;
      }

      batch.push({

        updateOne: {

          filter: {
            key:
              'new-product:' +
              item._id +
              ':' +
              user._id
          },

          update: {

            $setOnInsert: {

              to: user.email,

              subject:
                'New at SolveraDerma: ' +
                item.title,

              text:
                'Discover ' +
                item.title +
                ' at ' +
                (
                  env.APP_ORIGIN ||
                  'http://localhost:4000'
                ) +
                '/shop/' +
                item.slug +
                '\nManage product announcement preferences in your account: ' +
                (
                  env.APP_ORIGIN ||
                  'http://localhost:4000'
                ) +
                '/account/notifications',

              template: 'product',

              data: {

                title: item.title,

                slug: item.slug,

                image: item.images?.[0],

                price: item.variants?.length
                  ? Math.min(
                      ...item.variants.map(
                        v => v.price
                      )
                    )
                  : undefined
              },

              marketing: true,
              attempts: 0,
              nextAt: new Date()
            }
          },

          upsert: true
        }
      });

      if (batch.length === 100) {

        await Outbox.bulkWrite(
          batch,
          {
            ordered: false
          }
        );

        batch = [];
      }
    }

    if (batch.length) {

      await Outbox.bulkWrite(
        batch,
        {
          ordered: false
        }
      );
    }

    await Product.updateOne(
      {
        _id: item._id
      },

      {
        $set: {
          announcePending: false,
          announcedAt: new Date()
        }
      }
    );
  }
}