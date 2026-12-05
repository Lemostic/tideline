import { describe, expect, it } from 'vitest';
import {
  activeMembers,
  formatLeaveDays,
  groupSelectionState,
  isWeekend,
  lastMonthKeys,
  leaveCalendarGrid,
  leaveCalendarRange,
  leaveDaysInMonth,
  leaveDaysPerMonth,
  leaveDaysTotal,
  leaveHeatCells,
  leaveRecordsInRange,
  leaveSpanDays,
  leaveTypeLabel,
  memberPortraits,
  membersGroupedByRole,
  normalizeOvertimeAbsenceReason,
  OVERTIME_ABSENCE_REASON_MAX,
  overtimeAbsenceCount,
  overtimeAbsenceCountInMonth,
  overtimeBatchCount,
  overtimeByMemberMonth,
  overtimeDoneHours,
  overtimeHoursInMonth,
  overtimeHoursPerMonth,
  overtimeMembersAlreadyScheduled,
  overtimeRecordsAffectedByStatus,
  overtimeStatusLabel,
  performanceByMember,
  performanceByMonth,
  projectLeave,
  projectMembers,
  projectMeta,
  projectOvertime,
  projectPerformance,
  projectRolesOf,
  projectTenureStats,
  roleDistribution,
  roleName,
  roundLeaveDays,
  shiftLeaveAnchor,
  tenureDays,
  tenureIsActive,
  tenureOverlapsRange,
  tenureSummariesGroupedByRole,
  tenureSummaryForProject,
  toggleGroupSelection,
  upcomingWeekendDays,
  validateLeaveDays,
  validateLeaveInput,
  validateLeaveRange,
  validateOvertimeAbsenceReason,
} from '@/lib/team';
import type {
  LeaveRecord,
  LeaveType,
  OvertimeRecord,
  OvertimeStatus,
  PerformanceRecord,
  ProjectMetaField,
  ProjectRole,
  TeamMember,
} from '@/lib/types';

function member(id: string, projectId: string, status: 'active' | 'released'): TeamMember {
  return {
    id,
    projectId,
    roleId: 'r1',
    name: id,
    role: 'dev',
    status,
    joinedAt: '2026-01-01',
    releasedAt: status === 'released' ? '2026-06-01' : null,
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function overtime(
  id: string,
  projectId: string,
  memberId: string,
  date: string,
  hours: number,
  status: OvertimeStatus = 'done',
  absenceReason = '',
): OvertimeRecord {
  return {
    id,
    projectId,
    memberId,
    date,
    hours,
    status,
    absenceReason,
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function performance(
  id: string,
  projectId: string,
  memberId: string,
  date: string,
  points: number,
): PerformanceRecord {
  return {
    id,
    projectId,
    memberId,
    date,
    points,
    reason: 'r',
    category: 'delivery',
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function leave(
  id: string,
  projectId: string,
  memberId: string,
  startDate: string,
  endDate: string,
  days = 1,
  leaveType: LeaveType = 'personal',
): LeaveRecord {
  return {
    id,
    projectId,
    memberId,
    startDate,
    endDate,
    days,
    leaveType,
    reason: '家中有事',
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const roles: ProjectRole[] = [
  {
    id: 'r1',
    projectId: 'p1',
    name: '开发',
    color: '#2f6fd0',
    position: 0,
    createdAt: '',
    updatedAt: '',
  },
];

const meta: ProjectMetaField[] = [
  {
    id: 'm1',
    projectId: 'p1',
    name: '客户',
    value: '某集团',
    position: 0,
    createdAt: '',
    updatedAt: '',
  },
];

describe('team helpers', () => {
  it('区分周末', () => {
    expect(isWeekend('2026-10-31')).toBe(true);
    expect(isWeekend('2026-11-01')).toBe(true);
    expect(isWeekend('2026-11-02')).toBe(false);
  });

  it('按月汇总加班时长', () => {
    const records = [
      overtime('1', 'p1', 'a', '2026-10-03', 4),
      overtime('2', 'p1', 'a', '2026-10-04', 3.5),
      overtime('3', 'p1', 'a', '2026-09-27', 8),
    ];
    expect(overtimeHoursInMonth(records, '2026-10')).toBe(7.5);
  });

  it('本月加班只统计已出勤，排班与未出勤不计入', () => {
    const records = [
      overtime('1', 'p1', 'a', '2026-10-03', 8, 'done'),
      overtime('2', 'p1', 'b', '2026-10-04', 8, 'planned'),
      overtime('3', 'p1', 'c', '2026-10-05', 8, 'absent', '临时发烧请假'),
      overtime('4', 'p1', 'd', '2026-10-06', 4, 'done'),
    ];
    expect(overtimeHoursInMonth(records, '2026-10')).toBe(12);
    expect(overtimeAbsenceCountInMonth(records, '2026-10')).toBe(1);
    expect(overtimeAbsenceCountInMonth(records, '2026-09')).toBe(0);
    expect(overtimeDoneHours(records)).toBe(12);
    expect(overtimeAbsenceCount(records)).toBe(1);
  });

  it('未出勤原因必填且最多 200 字，非未出勤状态清空原因', () => {
    expect(validateOvertimeAbsenceReason('planned', '')).toBeNull();
    expect(validateOvertimeAbsenceReason('done', '   ')).toBeNull();
    expect(validateOvertimeAbsenceReason('absent', '   ')).toBe('请填写未出勤原因');
    expect(validateOvertimeAbsenceReason('absent', '临时发烧请假')).toBeNull();
    expect(
      validateOvertimeAbsenceReason('absent', 'x'.repeat(OVERTIME_ABSENCE_REASON_MAX + 1)),
    ).toBe(`未出勤原因最多 ${OVERTIME_ABSENCE_REASON_MAX} 字`);
    expect(
      validateOvertimeAbsenceReason('absent', 'x'.repeat(OVERTIME_ABSENCE_REASON_MAX)),
    ).toBeNull();
    // 按 Unicode 码点计数：200 个 emoji 仍算 200 字，与 Rust 侧一致。
    expect(
      validateOvertimeAbsenceReason('absent', '🙂'.repeat(OVERTIME_ABSENCE_REASON_MAX)),
    ).toBeNull();
    expect(
      validateOvertimeAbsenceReason('absent', '🙂'.repeat(OVERTIME_ABSENCE_REASON_MAX + 1)),
    ).toBe(`未出勤原因最多 ${OVERTIME_ABSENCE_REASON_MAX} 字`);
    expect(normalizeOvertimeAbsenceReason('absent', ' 临时发烧请假 ')).toBe('临时发烧请假');
    expect(normalizeOvertimeAbsenceReason('done', '历史原因')).toBe('');
  });

  it('加班状态有统一中文标签', () => {
    expect(overtimeStatusLabel('planned')).toBe('排班');
    expect(overtimeStatusLabel('done')).toBe('已出勤');
    expect(overtimeStatusLabel('absent')).toBe('未出勤');
  });

  it('按成员汇总绩效加减分并排序', () => {
    const records = [
      performance('1', 'p1', 'a', '2026-10-03', 5),
      performance('2', 'p1', 'a', '2026-10-04', -2),
      performance('3', 'p1', 'b', '2026-10-05', 3),
      performance('4', 'p1', 'b', '2026-09-05', 99),
    ];
    const result = performanceByMember(records, '2026-10');
    expect(result.map((item) => item.memberId)).toEqual(['a', 'b']);
    expect(result[0]).toMatchObject({ memberId: 'a', plus: 5, minus: 2, total: 3, count: 2 });
  });

  it('按项目隔离成员、加班、绩效、角色与元数据', () => {
    const members = [member('a', 'p1', 'active'), member('b', 'p2', 'released')];
    expect(activeMembers(members).map((item) => item.id)).toEqual(['a']);
    expect(projectMembers(members, 'p2').map((item) => item.id)).toEqual(['b']);
    expect(projectOvertime([overtime('1', 'p1', 'a', '2026-10-03', 4)], 'p1')).toHaveLength(1);
    expect(projectPerformance([performance('1', 'p2', 'b', '2026-10-03', 2)], 'p1')).toHaveLength(0);
    expect(projectRolesOf(roles, 'p1')).toHaveLength(1);
    expect(roleName(roles, 'r1')).toBe('开发');
    expect(projectMeta(meta, 'p1')[0].value).toBe('某集团');
  });

  it('统计多段投入：天数、开放段与项目汇总', () => {
    const first = {
      id: 't1',
      memberId: 'a',
      projectId: 'p1',
      startedAt: '2026-01-01',
      endedAt: '2026-01-10',
      note: '',
      createdAt: '',
      updatedAt: '',
    };
    const second = {
      ...first,
      id: 't2',
      startedAt: '2026-02-01',
      endedAt: null,
    };
    expect(tenureDays(first)).toBe(10);
    // 以固定 asOf 避免依赖今天
    expect(tenureDays(second, '2026-02-10')).toBe(10);
    expect(tenureIsActive(second)).toBe(true);

    const members = [member('a', 'p1', 'active')];
    const summaries = tenureSummaryForProject([first, second], members, 'p1', '2026-02-10');
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ totalDays: 20, active: true });
    expect(projectTenureStats(summaries)).toMatchObject({
      totalDays: 20,
      activeMembers: 1,
      historicalMembers: 0,
      segmentCount: 2,
    });
    expect(tenureOverlapsRange(first, '2026-01-05', '2026-01-20')).toBe(true);
    expect(tenureOverlapsRange(first, '2026-02-01', '2026-02-20')).toBe(false);
  });

  it('请假区间跨度按自然日含首尾计算，仅作填写参考', () => {
    expect(leaveSpanDays('2026-10-01', '2026-10-01')).toBe(1);
    expect(leaveSpanDays('2026-10-01', '2026-10-03')).toBe(3);
    expect(leaveSpanDays('2026-10-01', '2026-11-01')).toBe(32);
    // 结束早于开始时不算天数
    expect(leaveSpanDays('2026-10-05', '2026-10-01')).toBe(0);
    expect(leaveSpanDays('', '2026-10-01')).toBe(0);
  });

  it('请假天数允许两位小数，超出即截断为两位', () => {
    expect(roundLeaveDays(3)).toBe(3);
    expect(roundLeaveDays(0.5)).toBe(0.5);
    expect(roundLeaveDays(1.234)).toBe(1.23);
    expect(roundLeaveDays(2.005)).toBe(2.01);
    expect(roundLeaveDays(Number.NaN)).toBe(0);
    expect(formatLeaveDays(3)).toBe('3');
    expect(formatLeaveDays(3.5)).toBe('3.5');
    expect(formatLeaveDays(0.25)).toBe('0.25');
    expect(formatLeaveDays(2.005)).toBe('2.01');
  });

  it('请假天数必须大于 0、不超过 366 且最多两位小数', () => {
    expect(validateLeaveDays(0)).toBe('请假天数必须大于 0');
    expect(validateLeaveDays(-1)).toBe('请假天数必须大于 0');
    expect(validateLeaveDays(Number.NaN)).toBe('请填写请假天数');
    expect(validateLeaveDays(367)).toBe('请假天数不能超过 366 天');
    expect(validateLeaveDays(1.234)).toBe('请假天数最多 2 位小数');
    expect(validateLeaveDays(0.5)).toBeNull();
    expect(validateLeaveDays(1.25)).toBeNull();
    expect(validateLeaveDays(366)).toBeNull();
  });

  it('请假必填起止日期、结束不早于开始、事由 1–200 字', () => {
    expect(validateLeaveRange('', '2026-10-01')).toBe('请选择请假开始日期');
    expect(validateLeaveRange('2026-10-01', '')).toBe('请选择请假结束日期');
    expect(validateLeaveRange('2026-10-05', '2026-10-01')).toBe('结束日期不能早于开始日期');
    expect(validateLeaveRange('2020-01-01', '2026-01-01')).toBe('请假区间不能超过 366 天');
    expect(validateLeaveRange('2026-10-01', '2026-10-02')).toBeNull();

    expect(validateLeaveInput('2026-10-01', '2026-10-02', 0, '家中有事')).toBe(
      '请假天数必须大于 0',
    );
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1.234, '家中有事')).toBe(
      '请假天数最多 2 位小数',
    );
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, '   ')).toBe('请填写请假事由');
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, '家中有事')).toBeNull();
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, 'x'.repeat(201))).toBe(
      '请假事由最多 200 字',
    );
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, 'x'.repeat(200))).toBeNull();
    // 与 Rust 侧一致，按 Unicode 码点计数
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, '🙂'.repeat(200))).toBeNull();
    expect(validateLeaveInput('2026-10-01', '2026-10-02', 1, '🙂'.repeat(201))).toBe(
      '请假事由最多 200 字',
    );
  });

  it('请假类型有统一中文标签', () => {
    expect(leaveTypeLabel('annual')).toBe('年假');
    expect(leaveTypeLabel('sick')).toBe('病假');
    expect(leaveTypeLabel('other')).toBe('其他');
  });

  it('请假只做记录：天数全部计入，不区分审批状态', () => {
    const records = [
      leave('1', 'p1', 'a', '2026-10-01', '2026-10-03', 3),
      leave('2', 'p1', 'a', '2026-10-10', '2026-10-11', 0.5),
      leave('3', 'p1', 'b', '2026-10-05', '2026-10-06', 2.25),
    ];
    expect(leaveDaysTotal(records)).toBe(5.75);
    expect(projectLeave(records, 'p1')).toHaveLength(3);
    expect(projectLeave(records, 'p2')).toHaveLength(0);
    expect(leaveDaysInMonth(records, '2026-10')).toBe(5.75);
    expect(leaveDaysInMonth(records, '2026-09')).toBe(0);
  });

  it('跨月的请假按开始日期归属月份，不做天数切分', () => {
    const records = [leave('1', 'p1', 'a', '2026-10-28', '2026-11-02', 6)];
    expect(leaveDaysInMonth(records, '2026-10')).toBe(6);
    expect(leaveDaysInMonth(records, '2026-11')).toBe(0);
  });

  it('生成成员画像：汇总投入、加班、请假与绩效并给出标签', () => {
    const members = [member('a', 'p1', 'active'), member('b', 'p1', 'released')];
    const tenures = [
      {
        id: 't1',
        memberId: 'a',
        projectId: 'p1',
        startedAt: '2026-01-01',
        endedAt: '2026-01-10',
        note: '',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't2',
        memberId: 'b',
        projectId: 'p1',
        startedAt: '2026-02-01',
        endedAt: '2026-02-05',
        note: '',
        createdAt: '',
        updatedAt: '',
      },
    ];
    const portraits = memberPortraits(
      {
        members,
        tenures,
        overtime: [
          overtime('1', 'p1', 'a', '2026-10-03', 8, 'done'),
          overtime('2', 'p1', 'a', '2026-10-04', 8, 'absent', '临时有事'),
          overtime('3', 'p1', 'a', '2026-10-11', 8, 'absent', '临时有事'),
        ],
        leave: [leave('1', 'p1', 'a', '2026-10-01', '2026-10-06', 6)],
        roles,
      },
      'p1',
    );
    expect(portraits).toHaveLength(2);
    const a = portraits.find((item) => item.member.id === 'a');
    expect(a).toMatchObject({
      roleName: '开发',
      active: true,
      tenureDays: 10,
      tenureSegments: 1,
      overtimeHours: 8,
      overtimeDone: 1,
      overtimeAbsent: 2,
      leaveDays: 6,
      leaveCount: 1,
    });
    // 1/3 出勤率
    expect(a?.attendanceRate).toBeCloseTo(1 / 3);
    const tags = a?.tags.map((tag) => tag.key) ?? [];
    expect(tags).toContain('attendance-bad');
    expect(tags).toContain('leave-long');
    // 绩效敏感且与画像无关：画像不再包含任何绩效维度
    expect(tags).not.toContain('performance-good');
    expect(tags).not.toContain('performance-bad');
    expect(a).not.toHaveProperty('performancePoints');

    // 没有排班的成员出勤率为 null，而不是 0；已离组的成员带「已离组」标签
    const b = portraits.find((item) => item.member.id === 'b');
    expect(b?.attendanceRate).toBeNull();
    expect(b?.tags.map((tag) => tag.key)).toContain('released');
  });
});

describe('team role grouping (V0.17.0)', () => {
  const multiRoles: ProjectRole[] = [
    { id: 'r-dev', projectId: 'p1', name: '开发', color: '#2f6fd0', position: 1, createdAt: '', updatedAt: '' },
    { id: 'r-qa', projectId: 'p1', name: '测试', color: '#0f766e', position: 0, createdAt: '', updatedAt: '' },
    { id: 'r-idle', projectId: 'p1', name: '空闲角色', color: '#64748b', position: 2, createdAt: '', updatedAt: '' },
  ];
  const ma = { ...member('a', 'p1', 'active'), roleId: 'r-dev' };
  const mb = { ...member('b', 'p1', 'active'), roleId: 'r-qa' };
  const mc = { ...member('c', 'p1', 'released'), roleId: 'r-dev' };
  const md = { ...member('d', 'p1', 'active'), roleId: 'gone' };

  it('按角色分组，position 排序，空角色可选保留', () => {
    const groups = membersGroupedByRole([ma, mb, mc], multiRoles, true);
    expect(groups.map((group) => group.role?.name)).toEqual(['测试', '开发', '空闲角色']);
    expect(groups[0].members.map((m) => m.id)).toEqual(['b']);
    expect(groups[1].members.map((m) => m.id)).toEqual(['a', 'c']);
    // 默认不保留空角色
    const compact = membersGroupedByRole([ma, mb, mc], multiRoles);
    expect(compact.map((group) => group.role?.name)).toEqual(['测试', '开发']);
  });

  it('未分配到有效角色的成员归入 role=null 分组且排在最后', () => {
    const groups = membersGroupedByRole([md, ma], multiRoles);
    expect(groups).toHaveLength(2);
    expect(groups[1].role).toBeNull();
    expect(groups[1].members.map((m) => m.id)).toEqual(['d']);
  });

  it('投入汇总按角色分组并累计人天', () => {
    const tenures = [
      { id: 't1', memberId: 'a', projectId: 'p1', startedAt: '2026-01-01', endedAt: '2026-01-10', note: '', createdAt: '', updatedAt: '' },
      { id: 't2', memberId: 'b', projectId: 'p1', startedAt: '2026-02-01', endedAt: '2026-02-05', note: '', createdAt: '', updatedAt: '' },
    ];
    const summaries = tenureSummaryForProject(tenures, [ma, mb], 'p1');
    const groups = tenureSummariesGroupedByRole(summaries, multiRoles.filter((role) => role.id !== 'r-idle'));
    expect(groups).toHaveLength(2);
    const dev = groups.find((group) => group.role?.id === 'r-dev');
    expect(dev?.totalDays).toBe(10);
    expect(dev?.summaries).toHaveLength(1);
  });

  it('角色分布只统计在组成员，未分配有兜底名', () => {
    const items = roleDistribution([ma, mb, md], multiRoles);
    expect(items.map((item) => item.name)).toEqual(['测试', '开发', '未分配角色']);
    expect(items[2].count).toBe(1);
    expect(items[2].color).toBe('#64748b');
  });
});

describe('overtime by member & month (V0.17.0)', () => {
  it('按人 → 月两级分组，月份倒序、聚合工时', () => {
    const ma = member('a', 'p1', 'active');
    const mb = member('b', 'p1', 'active');
    const groups = overtimeByMemberMonth(
      [
        overtime('1', 'p1', 'a', '2026-11-01', 8, 'done'),
        overtime('2', 'p1', 'a', '2026-10-03', 4, 'done'),
        overtime('3', 'p1', 'a', '2026-10-04', 8, 'absent', '临时有事'),
        overtime('4', 'p1', 'a', '2026-10-10', 4, 'planned'),
        overtime('5', 'p1', 'b', '2026-10-03', 8, 'done'),
      ],
      [ma, mb],
    );
    // a 的工时更多排在前面
    expect(groups.map((group) => group.member.id)).toEqual(['a', 'b']);
    const a = groups[0];
    expect(a.months.map((month) => month.month)).toEqual(['2026-11', '2026-10']);
    expect(a.doneHours).toBe(12);
    expect(a.recordCount).toBe(4);
    expect(a.months[1]).toMatchObject({
      month: '2026-10',
      doneHours: 4,
      doneCount: 1,
      absentCount: 1,
      plannedCount: 1,
    });
    // 月内按日期升序
    expect(a.months[1].records.map((record) => record.id)).toEqual(['2', '3', '4']);
  });

  it('没有记录的成员不生成卡片', () => {
    const ma = member('a', 'p1', 'active');
    const mb = member('b', 'p1', 'active');
    const groups = overtimeByMemberMonth([overtime('1', 'p1', 'a', '2026-10-03', 4)], [ma, mb]);
    expect(groups).toHaveLength(1);
    expect(groups[0].member.id).toBe('a');
  });
});

describe('performance by month (V0.17.0)', () => {
  it('按月分组倒序，聚合加分/减分/净分', () => {
    const groups = performanceByMonth([
      performance('1', 'p1', 'a', '2026-11-05', 2),
      performance('2', 'p1', 'a', '2026-10-01', -3),
      performance('3', 'p1', 'b', '2026-10-20', 5),
      performance('4', 'p1', 'b', '2026-10-02', 1),
    ]);
    expect(groups.map((group) => group.month)).toEqual(['2026-11', '2026-10']);
    expect(groups[0]).toMatchObject({ plus: 2, minus: 0, net: 2, count: 1 });
    expect(groups[1]).toMatchObject({ plus: 6, minus: 3, net: 3, count: 3 });
    // 月内按日期倒序
    expect(groups[1].records.map((record) => record.id)).toEqual(['3', '4', '2']);
  });
});

describe('leave calendar (V0.17.0)', () => {
  it('请假区间展开为日历单元格，跨记录同日去重成员数', () => {
    const cells = leaveHeatCells(
      [
        leave('1', 'p1', 'a', '2026-10-01', '2026-10-03', 3),
        leave('2', 'p1', 'b', '2026-10-02', '2026-10-04', 3),
        leave('3', 'p1', 'a', '2026-10-03', '2026-10-03', 1, 'annual'),
      ],
      '2026-10-01',
      '2026-10-31',
    );
    expect(cells.get('2026-10-01')?.count).toBe(1);
    // 10-02、10-03 两人同时在请假；10-03 同成员两条记录只算一人
    expect(cells.get('2026-10-02')?.count).toBe(2);
    expect(cells.get('2026-10-03')?.count).toBe(2);
    expect(cells.get('2026-10-03')?.entries).toHaveLength(3);
    expect(cells.get('2026-10-04')?.count).toBe(1);
    expect(cells.has('2026-10-05')).toBe(false);
  });

  it('起止日期都按范围裁剪：早于范围开始的记录不会把天数平移进范围', () => {
    const cells = leaveHeatCells(
      [
        // 09/15 → 09/30，与 10 月范围无交集
        leave('1', 'p1', 'a', '2026-09-15', '2026-09-30', 16),
        // 09/25 → 11/05，横跨整个 10 月：只应落在 10/01 → 10/31 与 11/01 → 11/05
        leave('2', 'p1', 'b', '2026-09-25', '2026-11-05', 12),
        // 早于范围开始、晚于范围结束都已结束的旧记录
        leave('3', 'p1', 'c', '2026-09-01', '2026-09-02', 2),
      ],
      '2026-10-01',
      '2026-10-31',
    );
    // 无交集的记录不产生任何格子
    expect(cells.has('2026-09-30')).toBe(false);
    expect(cells.has('2026-11-01')).toBe(false);
    // 跨范围记录只在 10 月内展开
    expect(cells.get('2026-10-01')?.count).toBe(1);
    expect(cells.get('2026-10-31')?.count).toBe(1);
    expect(cells.size).toBe(31);
  });

  it('日历范围解析：年 / 月 / 周', () => {
    expect(leaveCalendarRange('year', '2026', 1)).toEqual({ fromKey: '2026-01-01', toKey: '2026-12-31' });
    expect(leaveCalendarRange('month', '2026-02', 1)).toEqual({ fromKey: '2026-02-01', toKey: '2026-02-28' });
    // 2026-11-18 是周三；周一为首时范围为 11-16 → 11-22
    expect(leaveCalendarRange('week', '2026-11-18', 1)).toEqual({ fromKey: '2026-11-16', toKey: '2026-11-22' });
    // 周日为首时范围为 11-15 → 11-21
    expect(leaveCalendarRange('week', '2026-11-18', 0)).toEqual({ fromKey: '2026-11-15', toKey: '2026-11-21' });
  });

  it('年视图网格：整年周列，首尾补 null，月份标签只在新月出现', () => {
    const grid = leaveCalendarGrid([], 'year', '2026', 1);
    // 2026-01-01 是周四，第一列从 2025-12-29 开始，前 3 格为 null
    expect(grid.weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(grid.weeks[0][3]).toMatchObject({ date: '2026-01-01', count: 0 });
    const lastWeek = grid.weeks.at(-1);
    // 2026-12-31 是周四：当周 12-28 → 12-31 在范围内，2027 年的部分补 null
    expect(lastWeek?.at(3)).toMatchObject({ date: '2026-12-31' });
    expect(lastWeek?.filter((cell) => cell !== null)).toHaveLength(4);
    expect(grid.monthLabels[0]).toMatchObject({ col: 0, month: '2026-01' });
    expect(grid.monthLabels.map((label) => label.month)).toEqual([
      '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
    ]);
  });

  it('月视图网格：只保留当月格子，前后补 null', () => {
    // 2026-02-01 是周日，周一为首时首列只有 2-01 在范围内
    const grid = leaveCalendarGrid([], 'month', '2026-02', 1);
    expect(grid.weeks[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(grid.weeks[0][6]).toMatchObject({ date: '2026-02-01' });
    expect(grid.weeks[1][0]).toMatchObject({ date: '2026-02-02' });
    // 2026-02-28 是周六，最后一格在当周末
    expect(grid.weeks.at(-1)?.at(5)).toMatchObject({ date: '2026-02-28' });
    expect(grid.weeks.at(-1)?.at(6)).toBeNull();
    expect(grid.monthLabels).toHaveLength(1);
  });

  it('周视图网格：单列且全年 7 格', () => {
    const grid = leaveCalendarGrid(
      [leave('1', 'p1', 'a', '2026-11-18', '2026-11-19', 2)],
      'week',
      '2026-11-18',
      1,
    );
    expect(grid.weeks).toHaveLength(1);
    // 整周 7 格都在范围内，其中两天有请假
    expect(grid.weeks[0]).toHaveLength(7);
    expect(grid.weeks[0].filter((cell) => (cell?.count ?? 0) > 0)).toHaveLength(2);
    expect(grid.weeks[0][0]).toMatchObject({ date: '2026-11-16', count: 0 });
    expect(grid.weeks[0][2]).toMatchObject({ date: '2026-11-18', count: 1 });
  });

  it('范围明细取有重叠的记录并倒序', () => {
    const records = [
      leave('1', 'p1', 'a', '2026-10-01', '2026-10-05', 5),
      leave('2', 'p1', 'b', '2026-10-04', '2026-10-06', 3),
      leave('3', 'p1', 'c', '2026-10-20', '2026-10-21', 2),
    ];
    const inRange = leaveRecordsInRange(records, '2026-10-01', '2026-10-07');
    expect(inRange.map((record) => record.id)).toEqual(['2', '1']);
    expect(leaveRecordsInRange(records, '2026-10-10', '2026-10-30')).toHaveLength(1);
  });

  it('锚点导航：周 ±7 天、月 ±1 月、年 ±1 年', () => {
    expect(shiftLeaveAnchor('week', '2026-11-18', 1)).toBe('2026-11-25');
    expect(shiftLeaveAnchor('week', '2026-11-18', -1)).toBe('2026-11-11');
    expect(shiftLeaveAnchor('month', '2026-01', -1)).toBe('2025-12');
    expect(shiftLeaveAnchor('month', '2026-12', 1)).toBe('2027-01');
    expect(shiftLeaveAnchor('year', '2026', -1)).toBe('2025');
    expect(shiftLeaveAnchor('year', '2026', 1)).toBe('2027');
  });
});

describe('chart aggregations (V0.17.0)', () => {
  it('近 N 月月份 key 升序生成', () => {
    expect(lastMonthKeys('2026-03', 3)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(lastMonthKeys('2026-01', 2)).toEqual(['2025-12', '2026-01']);
  });

  it('各月加班工时与请假天数聚合', () => {
    const ot = overtimeHoursPerMonth([
      overtime('1', 'p1', 'a', '2026-10-03', 4),
      overtime('2', 'p1', 'a', '2026-10-04', 3.5),
      overtime('3', 'p1', 'a', '2026-10-10', 8, 'planned'),
      overtime('4', 'p1', 'a', '2026-09-27', 8, 'absent', '临时有事'),
      overtime('5', 'p1', 'a', '2026-09-20', 8, 'done'),
    ]);
    expect(ot.get('2026-10')).toBe(7.5);
    expect(ot.get('2026-09')).toBe(8);

    const lv = leaveDaysPerMonth([
      leave('1', 'p1', 'a', '2026-10-01', '2026-10-03', 3),
      leave('2', 'p1', 'b', '2026-10-05', '2026-10-06', 1.5),
    ]);
    expect(lv.get('2026-10')).toBe(4.5);
  });
});

describe('overtime batch helpers', () => {
  it('最近周末：周一起算的一周里，本周六日在前、下周六日在后', () => {
    // 2026-12-07 是周一
    expect(upcomingWeekendDays('2026-12-07', 1)).toEqual([
      { date: '2026-12-12', label: '本周六', relative: true },
      { date: '2026-12-13', label: '本周日', relative: true },
      { date: '2026-12-19', label: '下周六', relative: true },
      { date: '2026-12-20', label: '下周日', relative: true },
    ]);
  });

  it('最近周末：今天 / 明天优先，再往后只写到下周', () => {
    // 2026-12-06 是周日：今天算在内，下一个周六已属下周
    expect(upcomingWeekendDays('2026-12-06', 1)).toEqual([
      { date: '2026-12-06', label: '今天', relative: true },
      { date: '2026-12-12', label: '下周六', relative: true },
      { date: '2026-12-13', label: '下周日', relative: true },
      { date: '2026-12-19', label: '12月19日 周六', relative: false },
    ]);
    // 2026-12-11 是周五：明天是周六，后天周日仍在本周
    expect(upcomingWeekendDays('2026-12-11', 1, 3).map((item) => item.label)).toEqual([
      '明天',
      '本周日',
      '下周六',
    ]);
  });

  it('最近周末：周日起算的一周，周日归属下一周', () => {
    // 周一起算时 12-13 是「本周日」；周日起算时它开启新的一周
    expect(upcomingWeekendDays('2026-12-07', 0, 4).map((item) => item.label)).toEqual([
      '本周六',
      '下周日',
      '下周六',
      '12月20日 周日',
    ]);
  });

  it('批量条数 = 去重成员 × 去重的非空日期', () => {
    expect(overtimeBatchCount(['a', 'b', 'a'], ['2026-12-05', ' 2026-12-05 ', ''])).toBe(2);
    expect(overtimeBatchCount([], ['2026-12-05'])).toBe(0);
    expect(overtimeBatchCount(['a'], [])).toBe(0);
  });

  it('找出在所选日期已有记录的成员，按 memberIds 顺序去重', () => {
    const records = [
      overtime('1', 'p1', 'a', '2026-12-05', 8, 'planned'),
      overtime('2', 'p1', 'b', '2026-12-06', 8, 'done'),
      overtime('3', 'p1', 'c', '2026-11-28', 8),
    ];
    expect(overtimeMembersAlreadyScheduled(records, ['c', 'b', 'a'], ['2026-12-05'])).toEqual(['a']);
    expect(overtimeMembersAlreadyScheduled(records, ['a', 'b', 'c'], ['2026-12-05', '2026-12-06'])).toEqual([
      'a',
      'b',
    ]);
    expect(
      overtimeMembersAlreadyScheduled(records, ['a', 'a', 'c'], ['2026-12-05', '2026-11-28']),
    ).toEqual(['a', 'c']);
    expect(overtimeMembersAlreadyScheduled(records, ['a', 'c'], ['2026-12-06'])).toEqual([]);
  });

  it('批量改状态只统计会变化的记录', () => {
    const records = [
      overtime('1', 'p1', 'a', '2026-12-05', 8, 'planned'),
      overtime('2', 'p1', 'b', '2026-12-05', 8, 'done'),
      overtime('3', 'p1', 'c', '2026-12-05', 8, 'absent', '临时调休'),
    ];
    expect(overtimeRecordsAffectedByStatus(records, 'done').map((item) => item.id)).toEqual([
      '1',
      '3',
    ]);
    expect(overtimeRecordsAffectedByStatus(records, 'planned').map((item) => item.id)).toEqual([
      '2',
      '3',
    ]);
    // 未出勤：排班与已出勤都要改；已是未出勤且原因相同的才算没变化
    expect(overtimeRecordsAffectedByStatus(records, 'absent', '临时调休')).toHaveLength(2);
    expect(overtimeRecordsAffectedByStatus(records, 'absent', '别的原因')).toHaveLength(3);
    expect(overtimeRecordsAffectedByStatus([], 'done')).toEqual([]);
  });

  it('分组选中态与整组切换', () => {
    expect(groupSelectionState(new Set(), [])).toBe('none');
    expect(groupSelectionState(new Set(['x']), ['a', 'b'])).toBe('none');
    expect(groupSelectionState(new Set(['a']), ['a', 'b'])).toBe('some');
    expect(groupSelectionState(new Set(['a', 'b']), ['a', 'b'])).toBe('all');

    // 未全选 → 整组选中，组外的选择保留
    const selected = toggleGroupSelection(new Set(['z']), ['a', 'b']);
    expect([...selected].sort()).toEqual(['a', 'b', 'z']);
    expect(groupSelectionState(selected, ['a', 'b'])).toBe('all');
    // 已全选 → 整组取消
    const cleared = toggleGroupSelection(selected, ['a', 'b']);
    expect([...cleared]).toEqual(['z']);
    // 部分选中 → 补齐为全选
    expect([...toggleGroupSelection(new Set(['a']), ['a', 'b'])]).toEqual(['a', 'b']);
    // 不改原集合
    const original = new Set(['a']);
    toggleGroupSelection(original, ['a', 'b']);
    expect([...original]).toEqual(['a']);
  });
});
