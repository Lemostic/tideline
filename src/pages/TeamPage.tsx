import { useMemo, useState } from 'react';
import { createForm } from '@formily/core';
import { Field, FormProvider } from '@formily/react';
import { FormItem, Input } from '@formily/antd-v5';
import { Button, Checkbox } from 'antd';
import { useNavigate } from 'react-router-dom';
import { AppSelect } from '@/components/AppSelect';
import { Icon } from '@/components/Icon';
import { EmptyState, Modal } from '@/components/Modal';
import { PageHeadBand } from '@/components/PageHeadBand';
import { BarChart, DonutChart, LineChart } from '@/components/charts';
import {
  buildProjectInsights,
  buildProjectOverview,
  overtimeMonthlyTrend,
  PROJECT_SORT_OPTIONS,
  projectFilterCounts,
  projectOvertimeRanking,
  projectRoleDistribution,
  selectProjectInsights,
  type ProjectInsight,
  type ProjectMetricScope,
  type ProjectSortKey,
} from '@/lib/projectHub';
import { formatLeaveDays, PROJECT_COLORS } from '@/lib/team';
import type { Project } from '@/lib/types';
import { useAppStore, useSnapshot } from '@/store/appStore';
import { useUiStore } from '@/store/uiStore';
import './team.css';

/**
 * 项目空间列表页（V0.19.0）。
 *
 * 从「静态名录」升级成可比较的项目台账：
 * - 顶部读数与口径切换（累计 / 本月）；
 * - 概览图表：跨项目加班排行、角色构成、近 12 个月加班趋势；
 * - 工具条：搜索、状态筛选（含计数）、排序；
 * - 项目行：完整读数（成员、投入人天、加班、绩效、请假）+ 角色构成条 + 预警。
 */
export function TeamPage() {
  const navigate = useNavigate();
  const snapshot = useSnapshot();
  const createProject = useAppStore((state) => state.createProject);
  const updateProject = useAppStore((state) => state.updateProject);
  const deleteProject = useAppStore((state) => state.deleteProject);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'archived' | 'starred' | 'idle'>('all');
  const [sort, setSort] = useState<ProjectSortKey>('updated-desc');
  const [scope, setScope] = useState<ProjectMetricScope>('all');

  const now = useMemo(() => new Date(), [snapshot.overtimeRecords]);

  const insights = useMemo(
    () =>
      buildProjectInsights({
        projects: snapshot.projects,
        teamMembers: snapshot.teamMembers,
        overtimeRecords: snapshot.overtimeRecords,
        performanceRecords: snapshot.performanceRecords,
        leaveRecords: snapshot.leaveRecords,
        memberTenures: snapshot.memberTenures,
        projectMetaFields: snapshot.projectMetaFields,
        projectRoles: snapshot.projectRoles,
        scope,
        now,
      }),
    [
      snapshot.projects,
      snapshot.teamMembers,
      snapshot.overtimeRecords,
      snapshot.performanceRecords,
      snapshot.leaveRecords,
      snapshot.memberTenures,
      snapshot.projectMetaFields,
      snapshot.projectRoles,
      scope,
      now,
    ],
  );

  const overview = useMemo(
    () => buildProjectOverview(insights, snapshot.teamMembers),
    [insights, snapshot.teamMembers],
  );

  const visible = useMemo(
    () =>
      selectProjectInsights(insights, {
        keyword,
        filter,
        sort,
        metaFields: snapshot.projectMetaFields,
      }),
    [insights, keyword, filter, sort, snapshot.projectMetaFields],
  );

  const filterCounts = useMemo(() => projectFilterCounts(insights), [insights]);
  const overtimeRanking = useMemo(() => projectOvertimeRanking(insights), [insights]);
  const roleDistribution = useMemo(() => projectRoleDistribution(insights), [insights]);
  const trend = useMemo(
    () => overtimeMonthlyTrend(snapshot.overtimeRecords, undefined, 12, now),
    [snapshot.overtimeRecords, now],
  );

  const requestConfirm = useUiStore((state) => state.requestConfirm);

  const removeProject = async (project: Project) => {
    const confirmed = await requestConfirm({
      title: `删除项目「${project.name}」`,
      description: '项目内成员、角色、元数据、加班与绩效记录都会删除，且不可恢复。',
      confirmLabel: '删除项目',
      tone: 'danger',
    });
    if (!confirmed) return;
    await deleteProject(project.id).catch(() => undefined);
  };

  const archiveProject = async (project: Project) => {
    await updateProject(project.id, {
      status: project.status === 'active' ? 'archived' : 'active',
    }).catch(() => undefined);
  };

  const hasData =
    snapshot.projects.length > 0 ||
    snapshot.overtimeRecords.length > 0 ||
    snapshot.performanceRecords.length > 0 ||
    snapshot.leaveRecords.length > 0;

  return (
    <div className="page team-page">
      <PageHeadBand
        eyebrow="项目管理 · 多项目资源"
        title="项目空间"
        description="成员、角色、请假与加班台账按项目独立维护，数据只在本机。"
        readouts={[
          { label: '项目', value: overview.projectCount },
          { label: '进行中', value: overview.activeProjects },
          { label: '已归档', value: overview.archivedProjects, tone: 'muted' },
          { label: '在组资源', value: overview.distinctMembers },
        ]}
        actions={
          <div className="page-actions">
            <div className="teams-scope">
              {(
                [
                  { key: 'all', label: '累计至今' },
                  { key: 'month', label: '本月' },
                ] as Array<{ key: ProjectMetricScope; label: string }>
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={scope === item.key}
                  className={`teams-scope-btn${scope === item.key ? ' is-active' : ''}`}
                  onClick={() => setScope(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              <Icon name="plus" size={14} /> 新建项目
            </button>
          </div>
        }
      />

      {/* 空项目时全 0 读数卡只是噪音，有数据后再出现 */}
      {hasData ? (
        <section className="team-stats" aria-label="项目概览">
          <div className="team-stat">
            <span>{scope === 'month' ? '本月加班' : '累计加班'}</span>
            <strong>
              {overview.overtimeHours}
              <em>h</em>
            </strong>
            <div className="team-stat-hint">
              {overview.overtimeAbsent > 0 ? `${overview.overtimeAbsent} 次未出勤` : '无未出勤'}
            </div>
          </div>
          <div className="team-stat">
            <span>投入人天</span>
            <strong>
              {overview.tenureDays}
              <em>天</em>
            </strong>
            <div className="team-stat-hint">
              {overview.activeMembers} 人在组 · {overview.releasedMembers} 人已释放
            </div>
          </div>
          <div className="team-stat">
            <span>绩效净分</span>
            <strong>{overview.performanceNet}</strong>
            <div className="team-stat-hint">跨项目合计</div>
          </div>
          <div className="team-stat">
            <span>请假合计</span>
            <strong>
              {formatLeaveDays(overview.leaveDays)}
              <em>天</em>
            </strong>
            <div className="team-stat-hint">{snapshot.leaveRecords.length} 条请假记录</div>
          </div>
        </section>
      ) : null}

      {snapshot.projects.length === 0 ? (
        <section className="team-panel">
          <div className="team-empty">
            <EmptyState
              icon={<Icon name="users" size={22} />}
              title="还没有项目"
              description="创建第一个项目，再添加成员与自定义角色。一个项目就是一套独立的资源台账。"
              action={
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                >
                  创建第一个项目
                </button>
              }
            />
          </div>
        </section>
      ) : (
        <>
          {/* 跨项目对比图表 */}
          <section className="teams-charts">
            <div className="team-panel chart-panel">
              <header className="chart-panel-head">
                <div>
                  <h3>加班分布</h3>
                  <p>各项目已出勤工时对比</p>
                </div>
              </header>
              {overtimeRanking.length > 0 ? (
                <BarChart
                  data={overtimeRanking.map((item) => ({
                    label: item.label,
                    value: item.value,
                    color: item.color,
                  }))}
                  unit="h"
                />
              ) : (
                <p className="chart-empty">还没有加班记录。</p>
              )}
            </div>

            <div className="team-panel chart-panel">
              <header className="chart-panel-head">
                <div>
                  <h3>角色构成</h3>
                  <p>跨项目在组成员的角色分布</p>
                </div>
              </header>
              {roleDistribution.length > 0 ? (
                <DonutChart
                  data={roleDistribution.map((item) => ({
                    label: item.label,
                    value: item.value,
                    color: item.color,
                  }))}
                  centerTitle={`${overview.activeMembers}`}
                  centerSubtitle="在组人次"
                />
              ) : (
                <p className="chart-empty">还没有在组成员。</p>
              )}
            </div>

            <div className="team-panel chart-panel">
              <header className="chart-panel-head">
                <div>
                  <h3>加班趋势</h3>
                  <p>近 12 个月已出勤工时</p>
                </div>
              </header>
              <LineChart
                points={trend.map((point) => ({
                  label: point.shortLabel,
                  value: point.value,
                }))}
                unit="h"
                area
                height={190}
              />
            </div>
          </section>

          {/* 工具条 */}
          <div className="teams-toolbar">
            <label className="teams-search">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={keyword}
                placeholder="搜索项目名称、说明或元数据"
                aria-label="搜索项目"
                onChange={(event) => setKeyword(event.target.value)}
              />
            </label>

            <div className="teams-filters" role="tablist" aria-label="项目筛选">
              {filterCounts.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.key}
                  className={`teams-filter${filter === item.key ? ' is-active' : ''}`}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                  <span>{item.count}</span>
                </button>
              ))}
            </div>

            <span className="grow" />

            <label className="teams-sort" title="排序方式">
              <Icon name="arrow-up-down" size={14} />
              <AppSelect
                className="teams-sort-select"
                value={sort}
                onChange={(event) => setSort(event.target.value as ProjectSortKey)}
                aria-label="项目排序方式"
              >
                {PROJECT_SORT_OPTIONS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </AppSelect>
              <Icon name="chevron-down" size={13} className="teams-sort-caret" />
            </label>
          </div>

          {visible.length === 0 ? (
            <section className="team-panel">
              <div className="team-empty">
                <EmptyState
                  icon={<Icon name="search" size={22} />}
                  title="没有匹配的项目"
                  description="换个关键词，或者把筛选条件放宽一点。"
                  action={
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        setKeyword('');
                        setFilter('all');
                      }}
                    >
                      清除筛选
                    </button>
                  }
                />
              </div>
            </section>
          ) : (
            <section className="project-list-section">
              <div className="project-list-head">
                <div>
                  <h2>项目列表</h2>
                  <p>点击整行进入项目；读数口径跟随顶部「累计至今 / 本月」切换。</p>
                </div>
                <span>
                  {visible.length} / {insights.length} 个项目
                </span>
              </div>
              <div className="project-list">
                {visible.map((insight) => (
                  <ProjectRow
                    key={insight.project.id}
                    insight={insight}
                    scope={scope}
                    onOpen={() => navigate(`/team/${insight.project.id}`)}
                    onEdit={() => {
                      setEditing(insight.project);
                      setModalOpen(true);
                    }}
                    onArchive={() => void archiveProject(insight.project)}
                    onRemove={() => void removeProject(insight.project)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <ProjectModal
        open={modalOpen}
        project={editing}
        onClose={() => setModalOpen(false)}
        onSubmit={async (input) => {
          if (editing) {
            await updateProject(editing.id, input);
          } else {
            const created = await createProject(input);
            setModalOpen(false);
            navigate(`/team/${created.id}`);
            return;
          }
          setModalOpen(false);
        }}
      />
    </div>
  );
}

/** 项目行：完整读数 + 角色构成 + 预警 */
function ProjectRow({
  insight,
  scope,
  onOpen,
  onEdit,
  onArchive,
  onRemove,
}: {
  insight: ProjectInsight;
  scope: ProjectMetricScope;
  onOpen: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onRemove: () => void;
}) {
  const { project } = insight;
  const idle = insight.idleDays >= 14;
  const label = scope === 'month' ? '本月' : '累计';

  return (
    <article
      className={`project-card project-row${project.status === 'archived' ? ' is-archived' : ''}`}
      style={{ '--project-color': project.color } as React.CSSProperties}
      onClick={onOpen}
    >
      <div className="project-row-main">
        <div className="project-card-top">
          <span className="project-color-dot" />
          <h2>{project.name}</h2>
          {project.status === 'archived' ? (
            <span className="project-status-badge">已归档</span>
          ) : null}
          {project.starred ? (
            <span className="project-star" aria-label="星标项目">
              ★
            </span>
          ) : null}
          {idle ? (
            <span className="project-idle-badge" title="超过 14 天没有任何动静">
              {insight.idleDays} 天没动
            </span>
          ) : null}
        </div>
        <p className="project-description">
          {project.description || '还没有项目说明，点击进入项目设置补充。'}
        </p>
        <div className="project-meta-chips">
          {insight.metaFields.length === 0 ? (
            <span className="is-muted">暂未配置元数据</span>
          ) : (
            insight.metaFields.slice(0, 4).map((field) => (
              <span key={field.id}>
                {field.name}
                {field.value ? `：${field.value}` : ''}
              </span>
            ))
          )}
        </div>
      </div>

      <div className="project-row-stats">
        <div>
          <strong>{insight.activeMembers}</strong>
          <span>在组成员</span>
        </div>
        <div>
          <strong>{insight.tenureDays}</strong>
          <span>投入人天</span>
        </div>
        <div>
          <strong>
            {insight.overtimeHours}
            <em>h</em>
          </strong>
          <span>{label}加班</span>
        </div>
        <div>
          <strong className={insight.overtimeAbsent > 0 ? 'is-danger' : ''}>
            {insight.overtimeAbsent}
          </strong>
          <span>未出勤</span>
        </div>
        <div>
          <strong className={insight.performanceNet < 0 ? 'is-danger' : ''}>
            {insight.performanceNet > 0 ? '+' : ''}
            {insight.performanceNet}
          </strong>
          <span>绩效净分</span>
        </div>
        <div>
          <strong>
            {formatLeaveDays(insight.leaveDays)}
            <em>天</em>
          </strong>
          <span>请假</span>
        </div>
      </div>

      {/* 角色构成条 */}
      {insight.roleCounts.length > 0 ? (
        <div className="project-role-bar" title="在组成员的角色构成">
          {insight.roleCounts.map((role) => (
            <span
              key={role.roleId}
              style={{
                flexGrow: role.count,
                backgroundColor: role.color,
              }}
              title={`${role.name}：${role.count} 人`}
            />
          ))}
        </div>
      ) : null}

      <div className="project-row-actions">
        <button
          type="button"
          className="btn btn-icon"
          aria-label={`编辑 ${project.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onEdit();
          }}
        >
          <Icon name="pencil" size={13} />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label={`${project.status === 'active' ? '归档' : '恢复'} ${project.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onArchive();
          }}
        >
          <Icon name={project.status === 'active' ? 'archive' : 'refresh'} size={13} />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label={`删除 ${project.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
        >
          <Icon name="trash" size={13} />
        </button>
        <span className="project-open">打开 →</span>
      </div>
    </article>
  );
}

interface ProjectFormValues {
  name: string;
  description: string;
  color: string;
  starred: boolean;
}

function ProjectColorPicker({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) {
  const color = value ?? PROJECT_COLORS[0];
  return (
    <div className="project-color-picker">
      {PROJECT_COLORS.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={`项目颜色 ${item}`}
          className={`project-color-option${color === item ? ' is-selected' : ''}`}
          style={{ backgroundColor: item }}
          onClick={() => onChange?.(item)}
        />
      ))}
      <Input
        value={color}
        maxLength={16}
        aria-label="自定义项目颜色"
        onChange={(event) => onChange?.(event.target.value)}
        className="project-color-input"
      />
    </div>
  );
}

function ProjectModal({
  open,
  project,
  onClose,
  onSubmit,
}: {
  open: boolean;
  project: Project | null;
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    description: string;
    color: string;
    starred: boolean;
  }) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  const initialKey = `${open}|${project?.id ?? 'new'}`;
  const form = useMemo(
    () =>
      createForm<ProjectFormValues>({
        initialValues: {
          name: project?.name ?? '',
          description: project?.description ?? '',
          color: project?.color ?? PROJECT_COLORS[0],
          starred: project?.starred ?? false,
        },
      }),
    // 打开/切换项目时重建表单
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialKey],
  );

  if (!open) return null;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const values = await form.submit<ProjectFormValues>();
      await onSubmit({
        name: values.name.trim(),
        description: values.description.trim(),
        color: values.color,
        starred: values.starred,
      });
    } catch (reason) {
      // 名称缺失的校验失败由 Formily 在字段旁提示
      if (!form.invalid) throw reason;
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormProvider form={form}>
      <Modal
        title={project ? '编辑项目' : '新建项目'}
        subtitle="项目是成员、角色、加班与绩效的独立容器"
        onClose={() => (busy ? undefined : onClose())}
        footer={
          <>
            <Button type="text" onClick={onClose} disabled={busy}>
              取消
            </Button>
            <Button type="primary" loading={busy} onClick={() => void submit()}>
              保存项目
            </Button>
          </>
        }
      >
        <Field
          name="name"
          title="项目名称"
          required
          decorator={[FormItem]}
          component={[
            Input,
            { placeholder: '例如：潮线 2.0 商业化', maxLength: 60, 'aria-label': '项目名称' },
          ]}
        />
        <Field
          name="description"
          title="项目说明"
          decorator={[FormItem]}
          component={[
            Input.TextArea,
            { placeholder: '目标、范围、当前阶段等', maxLength: 300, 'aria-label': '项目说明', autoSize: { minRows: 3, maxRows: 6 } },
          ]}
        />
        <Field
          name="color"
          title="项目颜色"
          decorator={[FormItem]}
          component={[ProjectColorPicker]}
        />
        <Field
          name="starred"
          title=" "
          decorator={[FormItem]}
          component={[Checkbox, { children: '星标项目（排在列表前面）' }]}
        />
      </Modal>
    </FormProvider>
  );
}
