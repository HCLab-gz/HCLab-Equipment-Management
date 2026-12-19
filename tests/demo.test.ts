import { it, expect } from 'vitest';
import { createDemoService } from '../src/lib/demo';
import { dateKey, offsetDay } from '../src/lib/domain';
import { questions } from '../src/data/questions';
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
};
it.each([80, 90, 100])('演示考试 %i 分时，仅满分发放注册凭证', async (score) => {
  const api = createDemoService(memory());
  const email = `exam-${score}@example.test`;
  const exam = await api.startExam(email);
  const answers = Object.fromEntries(
    exam.questions.map((q, i) => {
      const answer = questions.find((item) => item.id === q.id)!.answer;
      return [q.id, i < score / 10 ? answer : (answer + 1) % 4];
    }),
  );
  const result = await api.submitExam(exam.id, answers);
  expect(result.score).toBe(score);
  const registration = {
    email,
    token: result.token ?? 'no-proof',
    password: 'DemoOnly-Exam-2026',
    name: '考试验收',
    student_id: 'DEMO-QA',
    project: '演示',
  };
  if (score < 100) {
    await expect(api.register(registration)).rejects.toThrow(/考试/);
    expect(result.passed).toBe(false);
    expect(result.token).toBeUndefined();
  } else {
    expect(result.passed).toBe(true);
    await api.register(registration);
    expect((await api.snapshot()).profiles.find((p) => p.email === email)?.role).toBe('user');
  }
});
it('普通成员预约和续约立即生效，其他成员不能重复预约，取消后释放时段', async () => {
  const api = createDemoService(memory());
  await api.demoLogin!('user');
  await expect(api.saveEquipment({ name: '越权设备' })).rejects.toThrow();
  await expect(api.bookingAction('demo-booking', 'approve')).rejects.toThrow();
  const d = offsetDay(dateKey(), 1),
    input = {
      equipment_id: 'g1',
      starts_at: `${d}T09:00:00+08:00`,
      ends_at: `${d}T10:00:00+08:00`,
      purpose: '测试抓取',
    };
  await api.book(input);
  await expect(api.book(input)).rejects.toThrow('该时间已被预约');
  const b = (await api.snapshot()).bookings.find((x) => x.equipment_id === 'g1')!;
  expect(b.status).toBe('approved');
  const renewal = {
    ...input,
    starts_at: input.ends_at,
    ends_at: `${d}T11:00:00+08:00`,
    parent_id: b.id,
  };
  await api.book(renewal);
  const snapshot = await api.snapshot();
  expect(snapshot.bookings.find((x) => x.parent_id === b.id)?.status).toBe('approved');
  expect(snapshot.notices.map((n) => n.title)).toEqual(
    expect.arrayContaining(['预约成功', '续约成功']),
  );
  await api.demoLogin!('admin');
  expect((await api.snapshot()).notices).toEqual([]);
  await expect(api.book({ ...input, starts_at: `${d}T09:30:00+08:00` })).rejects.toThrow(
    /已被预约/,
  );
  await api.demoLogin!('user');
  await api.bookingAction(b.id, 'cancel');
  expect((await api.snapshot()).bookings.find((x) => x.id === b.id)?.status).toBe('cancelled');
  await api.demoLogin!('admin');
  await api.book(input);
});
it('自动确认的预约不能再审批，未到时间不能开始使用', async () => {
  const api = createDemoService(memory());
  await api.demoLogin!('admin');
  await expect(api.bookingAction('demo-booking', 'approve')).rejects.toThrow(/待审批/);
  await expect(api.bookingAction('demo-booking', 'reject', '测试')).rejects.toThrow();
  await api.demoLogin!('user');
  await expect(api.bookingAction('demo-booking', 'checkout')).rejects.toThrow();
});
it('未登录看不到个人记录，连续违规后阻止预约', async () => {
  const api = createDemoService(memory());
  expect((await api.snapshot()).bookings).toHaveLength(0);
  await api.demoLogin!('admin');
  await api.recordViolation('demo-user', '未归位');
  await api.recordViolation('demo-user', '再次超时');
  await api.demoLogin!('user');
  const d = offsetDay(dateKey(), 1);
  await expect(
    api.book({
      equipment_id: 'g1',
      starts_at: `${d}T09:00:00+08:00`,
      ends_at: `${d}T10:00:00+08:00`,
      purpose: '测试',
    }),
  ).rejects.toThrow();
});
it('演示模式管理员申请需超级管理员审核，普通管理员不能审核', async () => {
  const api = createDemoService(memory());
  const email = 'review-admin@example.test';
  const exam = await api.startExam(email);
  const result = await api.submitExam(
    exam.id,
    Object.fromEntries(
      exam.questions.map((q) => [q.id, questions.find((x) => x.id === q.id)!.answer]),
    ),
  );
  const registered = await api.register({
    email,
    password: 'DemoOnly-Review-2026',
    name: '申请管理员',
    student_id: 'DEMO-REVIEW',
    project: '演示',
    token: result.token!,
    requested_role: 'admin',
  });
  expect(registered.needsApproval).toBe(true);
  expect((await api.session())?.membership_status).toBe('pending');
  await expect(api.saveEquipment({})).rejects.toThrow(/审核/);
  const app = (await api.snapshot()).applications[0];
  await api.demoLogin!('admin');
  expect((await api.snapshot()).applications).toEqual([]);
  await expect(api.reviewMembership(app.id, 'approve')).rejects.toThrow(/超级管理员/);
  await api.demoLogin!('super_admin');
  expect((await api.snapshot()).applications).toHaveLength(1);
  await api.reviewMembership(app.id, 'approve');
  await api.login(email, 'DemoOnly-Review-2026');
  expect(await api.session()).toMatchObject({ role: 'admin', membership_status: 'approved' });
});

it('演示时段向成员提供预约人姓名，匿名不返回占用信息', async () => {
  const api = createDemoService(memory());
  expect((await api.snapshot()).busy).toEqual([]);
  await api.demoLogin!('user');
  const busy = (await api.snapshot()).busy.find((b) => b.equipment_id === 'franka');
  expect(busy).toMatchObject({ user_name: '陈同学', status: 'approved' });
  expect(busy).not.toHaveProperty('purpose');
  expect(busy).not.toHaveProperty('user_id');
});
