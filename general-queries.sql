SELECT
  pg_size_pretty(pg_relation_size('users')) AS table_size,
  pg_size_pretty(pg_indexes_size('users')) AS index_size,
  pg_size_pretty(pg_total_relation_size('users')) AS total_size;

  SELECT
  pg_size_pretty(pg_relation_size('todos')) AS table_size,
  pg_size_pretty(pg_indexes_size('todos')) AS index_size,
  pg_size_pretty(pg_total_relation_size('todos')) AS total_size;