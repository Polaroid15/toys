-- Отдельная БД для temporal-server (основная toys создаётся POSTGRES_DB)
CREATE DATABASE temporal;
GRANT ALL PRIVILEGES ON DATABASE temporal TO toys;
