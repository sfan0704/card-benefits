-- For reviewed CAR-153 setup, or a disposable database test.
-- Enable LOGIN and set the password separately in the intended project.
create role card_benefits_maintenance
  nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant connect on database postgres to card_benefits_maintenance;
alter role card_benefits_maintenance set default_transaction_read_only = on;
alter role card_benefits_maintenance set statement_timeout = '30s';
