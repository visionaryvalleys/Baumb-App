export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { addAlertSink, deliverAlert } = await import("@/server/alerts");
  addAlertSink(deliverAlert);
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.headers;
      }
      delete event.user;
      if (event.message) event.message = event.message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]");
      return event;
    },
  });
}

export async function onRequestError(error: unknown) {
  const { reportUnhandled } = await import("@/server/monitor");
  await reportUnhandled(error);
}
