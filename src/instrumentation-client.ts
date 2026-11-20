const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      dsn,
      beforeSend(event) {
        delete event.request;
        delete event.user;
        delete event.extra;
        return event;
      },
    });
  });
}
