-- The API connects as this role. It is not the table owner and not a superuser,
-- so Row-Level Security applies to every query it runs.
CREATE ROLE lawfirmos_app LOGIN PASSWORD 'dev_app_password' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE lawfirmos_test;
