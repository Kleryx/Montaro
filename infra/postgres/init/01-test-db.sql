-- Baza separată pentru teste (DATABASE_URL_TEST), cu PostGIS activat.
CREATE DATABASE montaro_test OWNER montaro;
\connect montaro_test
CREATE EXTENSION IF NOT EXISTS postgis;
