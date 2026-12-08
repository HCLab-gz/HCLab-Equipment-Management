-- Rebind native-account lookups without changing registration data or function grants.
begin;
do $migration$
declare
  old_filter constant text := 'u.project=''hclab-equipments-d0ehkkk05991a35''';
  new_filter constant text := 'u.project=''hclab-equipment-d0fsjxxv71bde148''';
  target record;
  definition text;
begin
  for target in
    select * from (values
      ('private.claim_registration(jsonb)'::regprocedure, 4),
      ('private.finish_registration(uuid)'::regprocedure, 2)
    ) as functions(signature, expected)
  loop
    definition := pg_get_functiondef(target.signature);
    if length(definition) - length(replace(definition, old_filter, ''))
        <> target.expected * length(old_filter) then
      raise exception 'Unexpected project filters in %', target.signature;
    end if;
    execute replace(definition, old_filter, new_filter);
  end loop;
end
$migration$;
commit;
