create table login_fails (
  ip text primary key,
  fails int not null default 0,
  fail_at bigint not null default 0
);
