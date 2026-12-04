create table auth_fails (
  space text not null,
  ip text not null,
  fails int not null default 0,
  fail_at bigint not null default 0,
  primary key (space, ip)
);

create table space_creations (
  ip text not null,
  created_at bigint not null
);

create index space_creations_ip_at on space_creations (ip, created_at);
create index space_creations_at on space_creations (created_at);
