# Notification System Design

## Stage 1

Students need to know about placements, results, and events in real time. Here are the core REST endpoints to support that:

**GET /notifications** — fetch all notifications for the logged-in student
```
Response: { notifications: [{ ID, Type, Message, Timestamp }] }
```

**GET /notifications/priority?n=10** — top-N notifications ranked by importance
```
Response: { priorityInbox: [...] }
```

**PATCH /notifications/:id/read** — mark a notification as read
```
Response: { success: true, id, read: true }
```

**GET /notifications?type=Placement** — filter by type (Placement / Result / Event)

For real-time delivery, I'd use **WebSockets** so students get notified instantly without refreshing the page.

---

## Stage 2

I'd go with **PostgreSQL** here. Notifications have a clear structure (type, student, timestamp) and we need reliable delivery — no duplicates, no missed rows. MongoDB is flexible but we don't need schema flexibility here, we need guarantees.

```sql
CREATE TYPE notification_type AS ENUM ('Placement', 'Result', 'Event');

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL,
  type       notification_type NOT NULL,
  message    TEXT NOT NULL,
  is_read    BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

As volume grows, the main problems are slow reads (full table scans) and write bottlenecks. I'd tackle these with composite indexes, table partitioning by month, and read replicas for SELECT-heavy traffic.

---

## Stage 3

The query is slow because there's no index — at 5 million rows, the DB scans every single row to find one student's unread notifications. `SELECT *` also pulls unnecessary data.

**Fix — add a composite index and select only what's needed:**
```sql
CREATE INDEX idx_notifications_student_unread
  ON notifications (student_id, is_read, created_at DESC);

SELECT id, type, message, created_at
FROM notifications
WHERE student_id = '1042' AND is_read = false
ORDER BY created_at DESC;
```

After this, the lookup is O(log N) instead of O(N).

**Should we index every column?** No — indexes speed up reads but slow down every INSERT and UPDATE. Only index what you actually query on.

**Students who got a Placement in the last 7 days:**
```sql
SELECT DISTINCT student_id FROM notifications
WHERE type = 'Placement' AND created_at >= NOW() - INTERVAL '7 days';
```

---

## Stage 4

Hitting the DB on every page load won't scale. I'd layer a few strategies:

**Redis cache** — cache each student's notifications with a short TTL (60s). When a new notification comes in, invalidate that student's cache. Most page loads never touch the DB.

**Cursor-based pagination** — never load all notifications at once. Fetch 20 at a time. This keeps queries fast and responses small.

**HTTP cache headers** — `Cache-Control: max-age=30` for an extra layer of client-side caching.

The tradeoff with caching is stale data — a student might see a notification 60 seconds late. That's acceptable here. WebSocket push can update the UI immediately even if the cache hasn't expired yet.

---

## Stage 5

The original `notify_all` has three big problems — it's sequential (50k students one by one), it's fragile (one email failure stops everything), and it hammers the DB with 50k individual inserts.

**Redesigned approach:**

```
function notify_all(student_ids, message):
  # Save everything to DB in one bulk transaction first
  bulk_insert_notifications(student_ids, message)

  # Then push batches to a queue — workers handle delivery independently
  for batch in chunk(student_ids, size=500):
    enqueue({ type: "EMAIL_BATCH", students: batch, message })
    enqueue({ type: "PUSH_BATCH",  students: batch, message })

worker_email():
  job = dequeue()
  for student in job.students:
    try: send_email(student, job.message)
    catch: requeue_with_backoff(job)  # retry only the failed batch
```

DB write happens once, atomically. Email and push are decoupled — if email fails for 200 students, only that batch retries, not all 50k. Email shouldn't be in the same transaction as the DB save because emails can't be rolled back.

---

## Stage 6

The priority inbox ranks notifications by type weight + recency:

```
score = TYPE_WEIGHT[Type] * 100000 + recencySeconds

Placement = 3  →  always shown first (career-critical)
Result    = 2
Event     = 1
```

I used a **Max-Heap** to efficiently maintain the top-N. Inserting a notification is O(log M), and extracting the top N is O(N log M). This is much better than re-sorting the full list every time a new notification arrives.

As new notifications stream in, they're inserted into the heap directly. The top-N can be read at any time without re-processing the entire dataset.

**Code:** `notification_app_be/src/index.js`  
**Endpoint:** `GET /api/notifications/priority?n=10`