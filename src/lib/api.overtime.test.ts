import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './api';
import type { OvertimeRecord } from './types';

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    },
  });
});

async function makeMember() {
  const project = await api.createProject({ name: '项目' });
  const role = await api.createProjectRole({ projectId: project.id, name: '开发' });
  const member = await api.createTeamMember({
    projectId: project.id,
    roleId: role.id,
    name: '张三',
  });
  return { project, role, member };
}

describe('周末加班未出勤（V0.13.2）', () => {
  it('未出勤必须填写原因，保存时去掉首尾空白', async () => {
    const { member } = await makeMember();
    await expect(
      api.createOvertime({
        memberId: member.id,
        date: '2026-10-31',
        hours: 8,
        status: 'absent',
        absenceReason: '   ',
      }),
    ).rejects.toThrow('请填写未出勤原因');

    await expect(
      api.createOvertime({
        memberId: member.id,
        date: '2026-10-31',
        hours: 8,
        status: 'absent',
        absenceReason: 'x'.repeat(201),
      }),
    ).rejects.toThrow('最多 200 字');

    const record = await api.createOvertime({
      memberId: member.id,
      date: '2026-10-31',
      hours: 8,
      status: 'absent',
      absenceReason: ' 临时发烧请假 ',
    });
    expect(record.status).toBe('absent');
    expect(record.absenceReason).toBe('临时发烧请假');
    expect((await api.getSnapshot()).overtimeRecords[0].absenceReason).toBe('临时发烧请假');
  });

  it('切回已出勤时清空原因，再次标记未出勤需要重新填写', async () => {
    const { member } = await makeMember();
    const record = await api.createOvertime({
      memberId: member.id,
      date: '2026-10-31',
      hours: 8,
      status: 'absent',
      absenceReason: '事假',
    });
    const done = await api.updateOvertime({ id: record.id, patch: { status: 'done' } });
    expect(done.status).toBe('done');
    expect(done.absenceReason).toBe('');
    await expect(
      api.updateOvertime({ id: record.id, patch: { status: 'absent' } }),
    ).rejects.toThrow('请填写未出勤原因');
    const absent = await api.updateOvertime({
      id: record.id,
      patch: { status: 'absent', absenceReason: '临时调休' },
    });
    expect(absent.absenceReason).toBe('临时调休');
  });

  it('读取旧 localStorage 数据时补齐 absenceReason，并清理非未出勤的残留原因', async () => {
    const { project, role, member } = await makeMember();
    const legacy: OvertimeRecord[] = [
      {
        id: 'ot_legacy',
        projectId: project.id,
        memberId: member.id,
        date: '2026-10-31',
        hours: 8,
        status: 'done',
        absenceReason: '不该保留的历史原因',
        note: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const raw = JSON.parse(storage.get('tideline.db.v1') ?? '{}');
    storage.set(
      'tideline.db.v1',
      JSON.stringify({ ...raw, overtimeRecords: legacy, teamMembers: [], projects: [], projectRoles: [] }),
    );
    const snapshot = await api.getSnapshot();
    expect(snapshot.overtimeRecords[0].absenceReason).toBe('');
    expect(snapshot.overtimeRecords[0].status).toBe('done');
    expect(role.id).toBeTruthy();
  });
});

describe('周末加班批量操作', () => {
  async function makeTeam(names: string[]) {
    const project = await api.createProject({ name: '批量项目' });
    const role = await api.createProjectRole({ projectId: project.id, name: '开发' });
    const members = [];
    for (const name of names) {
      members.push(await api.createTeamMember({ projectId: project.id, roleId: role.id, name }));
    }
    return { project, role, members };
  }

  it('按成员 × 日期整批创建，日期在外、成员在内', async () => {
    const { project, members } = await makeTeam(['甲', '乙', '丙']);
    const records = await api.createOvertimeBatch({
      memberIds: members.map((item) => item.id),
      dates: ['2026-12-05', '2026-12-06'],
      hours: 7.54,
      status: 'planned',
      note: '版本发布支持',
    });
    expect(records).toHaveLength(6);
    expect(records.slice(0, 3).map((item) => item.date)).toEqual([
      '2026-12-05',
      '2026-12-05',
      '2026-12-05',
    ]);
    expect(records.slice(3).every((item) => item.date === '2026-12-06')).toBe(true);
    expect(records.slice(0, 3).map((item) => item.memberId)).toEqual(members.map((item) => item.id));
    expect(records.every((item) => item.projectId === project.id)).toBe(true);
    expect(records.every((item) => item.hours === 7.5)).toBe(true);
    expect(records.every((item) => item.status === 'planned')).toBe(true);
    expect(records.every((item) => item.note === '版本发布支持')).toBe(true);
    expect((await api.getSnapshot()).overtimeRecords).toHaveLength(6);
  });

  it('重复的成员与日期只算一次，空白日期被忽略', async () => {
    const { members } = await makeTeam(['甲', '乙']);
    const records = await api.createOvertimeBatch({
      memberIds: [members[0].id, members[1].id, members[0].id],
      dates: ['2026-12-05', ' 2026-12-05 ', '2026-12-06'],
      hours: 8,
    });
    expect(records).toHaveLength(4);
    expect(new Set(records.map((item) => `${item.memberId}:${item.date}`)).size).toBe(4);
    expect(records.every((item) => item.status === 'planned')).toBe(true);
    expect(records.every((item) => item.note === '')).toBe(true);
  });

  it('任一成员不存在时整批拒绝，不留下半截数据', async () => {
    const { members } = await makeTeam(['甲', '乙']);
    await expect(
      api.createOvertimeBatch({
        memberIds: [members[0].id, 'member_missing'],
        dates: ['2026-12-05'],
        hours: 8,
      }),
    ).rejects.toThrow('项目成员不存在');
    expect((await api.getSnapshot()).overtimeRecords).toHaveLength(0);
  });

  it('空成员 / 空日期 / 非法时长 / 未出勤缺原因都会被拒绝', async () => {
    const { members } = await makeTeam(['甲']);
    const base = { dates: ['2026-12-05'], hours: 8 };
    await expect(api.createOvertimeBatch({ ...base, memberIds: [] })).rejects.toThrow(
      '请至少选择一位成员',
    );
    await expect(
      api.createOvertimeBatch({ ...base, memberIds: [members[0].id], dates: ['  '] }),
    ).rejects.toThrow('请选择加班日期');
    await expect(
      api.createOvertimeBatch({ ...base, memberIds: [members[0].id], hours: 0 }),
    ).rejects.toThrow('加班时长必须大于 0');
    await expect(
      api.createOvertimeBatch({
        ...base,
        memberIds: [members[0].id],
        status: 'absent',
        absenceReason: '   ',
      }),
    ).rejects.toThrow('请填写未出勤原因');
    expect((await api.getSnapshot()).overtimeRecords).toHaveLength(0);

    // 带上原因后可以整批标为未出勤，共用 trim 后的同一条
    const absent = await api.createOvertimeBatch({
      ...base,
      memberIds: [members[0].id],
      status: 'absent',
      absenceReason: ' 项目统一调休 ',
    });
    expect(absent[0].absenceReason).toBe('项目统一调休');
  });

  it('批量改状态只返回真正改动的记录，未出勤必须带原因', async () => {
    const { members } = await makeTeam(['甲', '乙', '丙']);
    const created = await api.createOvertimeBatch({
      memberIds: members.map((item) => item.id),
      dates: ['2026-12-05'],
      hours: 8,
    });
    const [first, second, third] = created;

    await api.updateOvertime({
      id: third.id,
      patch: { status: 'absent', absenceReason: '临时调休' },
    });

    const done = await api.updateOvertimeStatusBatch({
      ids: [first.id, second.id, third.id, 'ot_missing'],
      status: 'done',
    });
    expect(done).toHaveLength(3);
    expect(done.every((item) => item.status === 'done' && item.absenceReason === '')).toBe(true);
    let snapshot = await api.getSnapshot();
    expect(snapshot.overtimeRecords.every((item) => item.status === 'done')).toBe(true);

    // 已是目标状态：不改动
    expect(
      await api.updateOvertimeStatusBatch({ ids: [first.id], status: 'done' }),
    ).toHaveLength(0);

    // 未出勤缺原因：拒绝，数据保持原样
    await expect(
      api.updateOvertimeStatusBatch({ ids: [first.id], status: 'absent' }),
    ).rejects.toThrow('请填写未出勤原因');
    snapshot = await api.getSnapshot();
    expect(snapshot.overtimeRecords.find((item) => item.id === first.id)?.status).toBe('done');

    const absent = await api.updateOvertimeStatusBatch({
      ids: [first.id, second.id],
      status: 'absent',
      absenceReason: ' 项目统一调休 ',
    });
    expect(absent).toHaveLength(2);
    expect(absent.every((item) => item.absenceReason === '项目统一调休')).toBe(true);
    expect(
      await api.updateOvertimeStatusBatch({
        ids: [first.id],
        status: 'absent',
        absenceReason: '项目统一调休',
      }),
    ).toHaveLength(0);

    await expect(api.updateOvertimeStatusBatch({ ids: [], status: 'planned' })).rejects.toThrow(
      '请先选择加班记录',
    );
  });

  it('批量删除整批生效，空选择被拒绝', async () => {
    const { members } = await makeTeam(['甲', '乙']);
    const created = await api.createOvertimeBatch({
      memberIds: members.map((item) => item.id),
      dates: ['2026-12-05', '2026-12-06'],
      hours: 8,
    });
    await api.deleteOvertimeBatch({
      ids: [created[0].id, created[1].id, 'ot_missing'],
    });
    const snapshot = await api.getSnapshot();
    expect(snapshot.overtimeRecords).toHaveLength(2);
    expect(snapshot.overtimeRecords.every((item) => item.date === '2026-12-06')).toBe(true);

    await expect(api.deleteOvertimeBatch({ ids: [] })).rejects.toThrow('请先选择加班记录');
  });
});
