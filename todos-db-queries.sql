
-- Q3
UPDATE todos
SET status = 'completed'::todo_status
WHERE id = 31441;

-- Q4 
EXPLAIN ANALYZE SELECT * FROM todos
WHERE user_id = 190;

-- Q6
SELECT *
FROM todos
WHERE due_date < NOW()
AND status = 'pending' OR status = 'in_progress'
ORDER BY due_date ASC;

-- Q7
SELECT user_id, COUNT(*) AS total_todos
FROM todos
GROUP BY user_id;

-- Q9
DELETE FROM users WHERE id = 3;

-- Q10
SELECT 
DISTINCT ON (t.user_id)
t.id AS todo_id,
t.title,
t.created_at,
u.id as user_id,
u.name as user_name
FROM todos t
JOIN users u ON t.user_id = u.id 
ORDER BY t.user_id, t.created_at DESC;

-- Q11
EXPLAIN ANALYZE SELECT
u.id AS id,
u.name AS username,
u.email AS email,
SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS complete_task,
SUM(CASE WHEN t.status = 'pending' OR t.status = 'in_progress' THEN 1 ELSE 0 END) AS uncomplete_task
FROM users u
JOIN todos t ON t.user_id = u.id
GROUP BY u.id, u.name, u.email;

EXPLAIN ANALYZE SELECT * FROM todos
WHERE status != 'completed'::todo_status
AND created_at > NOW() - interval '7 days';

ALTER TABLE todos
ADD COLUMN completed_on TIMESTAMPTZ; 

EXPLAIN ANALYZE SELECT u.id AS user_id, 
u.name, 
u.email,
COUNT(*) AS total_todos
FROM todos t
JOIN users u on u.id = t.user_id
GROUP BY u.id, u.name ,u.email
HAVING COUNT(*) FILTER (
    WHERE t.status = 'completed'
    AND t.completed_on >= NOW() - interval '30 days'
) = 0;


select * from todos t 
--where t.status = 'completed'
where t.completed_on is not null
and id < 100000;

CREATE OR REPLACE PROCEDURE update_completed_on_batched()
LANGUAGE plpgsql
AS $$
DECLARE
  batch_size INT := 100000;
  updated    INT;
  total      INT := 0;
BEGIN
  LOOP
    UPDATE todos
    SET
      completed_on = CASE
                       WHEN status = 'completed' AND completed_on IS NULL
                       THEN created_at + (random() * INTERVAL '30 days')
                       ELSE completed_on
                     END,
      priority = floor(random() * 3)::int
    WHERE id IN (
      SELECT id FROM todos
      WHERE completed_on IS NULL
         OR priority IS NULL
      LIMIT batch_size
    );

    GET DIAGNOSTICS updated = ROW_COUNT;
    total := total + updated;
    EXIT WHEN updated = 0;

    COMMIT;
    RAISE NOTICE 'Committed % rows (total so far: %)', updated, total;

    PERFORM pg_sleep(0.1);
  END LOOP;

  RAISE NOTICE 'Done. Total rows updated: %', total;
END;
$$;

CALL update_completed_on_batched();

EXPLAIN ANALYZE SELECT
u.id AS id,
u.name AS username,
u.email AS email,
t.priority,
COUNT(*) AS total,
SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS complete_task,
SUM(CASE WHEN t.status = 'pending' OR t.status = 'in_progress' THEN 1 ELSE 0 END) AS uncomplete_task
FROM users u
JOIN todos t ON t.user_id = u.id
GROUP BY u.id, u.name, u.email, t.priority;

select
	u.id as user_id,
	u.name as username,
	DATE_TRUNC('week', t.completed_on) as week_start,
	COUNT(*) as completed_todos
from users u
join todos t on u.id = t.user_id
where t.status = 'completed' 
	and t.completed_on is not null
group by u.id, u.name, week_start
order by u.id, week_start;
