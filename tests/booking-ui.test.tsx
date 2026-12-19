import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EquipmentBadge } from '../src/components/ui';
import { seed, student } from '../src/data/seed';
import { EquipmentDetail } from '../src/pages/EquipmentDetail';

vi.mock('../src/lib/store', () => ({ useApp: () => ({ data, user: student }) }));

const data = seed();
const equipment = data.equipment[0];
const reservation = {
  equipment_id: equipment.id,
  user_name: '张同学',
  starts_at: '2099-01-05T09:00:00+08:00',
  ends_at: '2099-01-05T10:00:00+08:00',
  status: 'approved' as const,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(reservation.starts_at));
  data.busy = [reservation];
});
afterEach(() => vi.useRealTimers());

it('预约开始时显示占用，到达结束时间后恢复可约，逾期未归还仍显示使用中', () => {
  const badge = () => renderToStaticMarkup(<EquipmentBadge equipment={equipment} />);
  expect(badge()).toContain('当前已占用');
  vi.setSystemTime(new Date(reservation.ends_at));
  expect(badge()).toContain('正常可预约');
  data.busy = [{ ...reservation, status: 'in_use' }];
  expect(badge()).toContain('使用中');
  expect(
    renderToStaticMarkup(<EquipmentBadge equipment={{ ...equipment, status: 'maintenance' }} />),
  ).toContain('维护中');
});

it('下一位成员已预约时，日历标记占用并禁止续约，取消后可续约', () => {
  vi.setSystemTime(new Date('2099-01-04T08:00:00+08:00'));
  const original = {
    ...data.bookings[0],
    equipment_id: equipment.id,
    starts_at: '2099-01-05T08:00:00+08:00',
    ends_at: reservation.starts_at,
    status: 'approved' as const,
  };
  data.bookings = [original];
  const render = () =>
    renderToStaticMarkup(
      <MemoryRouter initialEntries={[`/equipment/${equipment.id}?renew=${original.id}`]}>
        <Routes>
          <Route path="/equipment/:id" element={<EquipmentDetail />} />
        </Routes>
      </MemoryRouter>,
    );
  const occupied = render();
  expect(occupied).toContain('已占用 · 预约人：张同学');
  expect(occupied).toContain('已被预约，请选择其他时段');
  expect(occupied).toMatch(/<button[^>]*disabled[^>]*>确认续约/);
  data.busy = [{ ...reservation, status: 'cancelled' }];
  expect(render()).toMatch(/<button class="button full">确认续约/);
});
