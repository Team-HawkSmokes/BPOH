-- A pending account deletion can be cancelled during its grace period (POST /api/v1/me/delete/cancel).
-- The request row records that outcome; 'failed' or 'completed' would misreport it, and deleting the
-- row would lose the audit trail of the request.
alter type public.data_request_status add value if not exists 'cancelled';
