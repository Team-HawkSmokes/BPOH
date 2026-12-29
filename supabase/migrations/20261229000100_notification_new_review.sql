-- Allow the `new_review` notification event (item 9): a new review left on a company notifies its
-- owners. The shared `notificationEvents` list and the API now emit `new_review`, so both checks
-- that gate it (`notifications.type`, `notification_preferences.event_type`) must accept it.

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in (
    'new_application', 'status_change', 'new_message', 'job_alert', 'verification_decision',
    'report_resolved', 'new_review'
  ));

alter table public.notification_preferences
  drop constraint notification_preferences_event_type_check,
  add constraint notification_preferences_event_type_check check (event_type in (
    'new_application', 'status_change', 'new_message', 'job_alert', 'verification_decision',
    'report_resolved', 'new_review'
  ));
