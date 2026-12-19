-- New exams use the automatic booking rules. Previous exam snapshots and
-- proofs keep their original version, answers and expiration.
begin;
alter table private.exam_attempts alter column rules_version set default '2026-12-v4';
alter table public.profiles alter column rules_version set default '2026-12-v4';

insert into private.questions(id, question, options, answer, explanation) values
  (7, '已完成机器人专项培训的成员，使用机器人前还须怎样预约和登记？',
   '["口头告诉同学即可","提交后随时使用","预约成功后在预约时段内登记开始使用","只登记姓名"]'::jsonb, 2, '预约成功即生效。请在本人预约时段内登记开始使用。'),
  (8, '已预约 14:00–16:00，希望连续使用到 17:00，应怎样操作？',
   '["无人催促就继续","先继续再补登记","提前续约 16:00–17:00，成功后到时登记衔接","换账号继续"]'::jsonb, 2, '续约须紧接原预约，符合条件且时段空闲时自动生效。'),
  (12, '课题组统一采购的传感器如何领用？',
   '["先借后登记","预约成功后在预约时段内登记领用","联系上一位直接转借","谁先拿到谁使用"]'::jsonb, 1, '公共传感器由管理员录入平台，须先预约，再按时登记领用。'),
  (18, '预约成功是否代表已通过机器人专项培训？',
   '["是","否，仍须接受专项培训并按操作规程执行","仅大型机器人需要","考试满分就不需要"]'::jsonb, 1, '通用考试与预约不能替代设备专项培训。'),
  (23, '想预约的设备在日历上显示该时段已占用，应怎样做？',
   '["重复提交同一时段","选择与已有预约不重叠的空闲时段","先用五分钟","借用他人的预约"]'::jsonb, 1, '同一设备的预约时段不得重叠，即使只有部分时间重叠也无法预约。'),
  (25, '续约未成功，原预约时段已经结束，应怎样做？',
   '["等下一位来催再归还","停止使用并按原约定归还","取消后继续使用","请其他同学代预约"]'::jsonb, 1, '续约未成功时，须按原预约时间停止使用并归还。')
on conflict (id) do update set
  question = excluded.question,
  options = excluded.options,
  answer = excluded.answer,
  explanation = excluded.explanation;

-- Extend only the version check, preserving the existing registration checks and grants.
do $migration$
declare
  old_check constant text := $sql$attempt.rules_version not in ('2026-09-v2','2026-09-v3')$sql$;
  new_check constant text := $sql$attempt.rules_version not in ('2026-09-v2','2026-09-v3','2026-12-v4')$sql$;
  target regprocedure;
  definition text;
begin
  foreach target in array array[
    'public.submit_exam(uuid,jsonb)'::regprocedure,
    'private.claim_registration(jsonb)'::regprocedure,
    'private.finish_registration(uuid)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if position(old_check in definition) > 0 then
      execute replace(definition, old_check, new_check);
    elsif position(new_check in definition) = 0 then
      raise exception 'Unexpected rules check in %', target;
    end if;
  end loop;
end
$migration$;
commit;
