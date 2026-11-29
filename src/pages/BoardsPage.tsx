import { useMemo, useState } from 'react';
import { AppSelect } from '@/components/AppSelect';
import { Icon } from '@/components/Icon';
import { EmptyState, Modal } from '@/components/Modal';
import { PageHeadBand } from '@/components/PageHeadBand';
import { BarChart, DonutChart } from '@/components/charts';
import { NewBoardCard } from '@/features/home/BoardCard';
import {
  BOARD_IDLE_DAYS,
  BOARD_SORT_OPTIONS,
  boardFilterCounts,
  boardLabelDistribution,
  buildBoardInsights,
  buildBoardOverview,
  buildListInsights,
  groupBoardsBySet,
  selectBoardInsights,
  type BoardFilterKey,
  type BoardInsight,
  type BoardSortKey,
} from '@/lib/boardHub';
import { formatRelativeTime } from '@/lib/date';
import type { Board } from '@/lib/types';
import { boardColorValue } from '@/lib/types';
import { useAppStore, useSnapshot } from '@/store/appStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
// 图表与面板样式复用 team.css（看板管理页与项目管理页共用同一套视觉语言）
import './team.css';
import './boards.css';

/**
 * 看板管理页（V0.19.0）。
 *
 * 从「一排卡片」升级成管理面板：
 * - 顶部读数：看板数、任务数、完成率、逾期、停滞；
 * - 概览图表：任务最多的看板、标签分布；
 * - 工具条：搜索、状态筛选（含计数）、排序；
 * - 看板卡片：完成进度、逾期 / 积压 / 停滞预警、列负载条、所属看板集；
 * - 看板集分组视图。
 */
export function BoardsPage() {
  const snapshot = useSnapshot();
  const toggleStar = useAppStore((state) => state.toggleStar);
  const openNewBoard = useUiStore((state) => state.openNewBoard);
  const weekStartsOn = useSettingsStore((state) => state.weekStartsOn);

  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = useState<BoardFilterKey>('all');
  const [sort, setSort] = useState<BoardSortKey>('updated-desc');
  const [groupBySet, setGroupBySet] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), [snapshot.cards]);

  const insights = useMemo(
    () =>
      buildBoardInsights(
        snapshot.boards,
        snapshot.lists,
        snapshot.cards,
        snapshot.boardSets,
        now,
        weekStartsOn,
      ),
    [snapshot.boards, snapshot.lists, snapshot.cards, snapshot.boardSets, now, weekStartsOn],
  );

  const overview = useMemo(
    () => buildBoardOverview(insights, snapshot.cards, now),
    [insights, snapshot.cards, now],
  );

  const visible = useMemo(
    () => selectBoardInsights(insights, { keyword, filter, sort }),
    [insights, keyword, filter, sort],
  );

  const filterCounts = useMemo(() => boardFilterCounts(insights), [insights]);
  const labels = useMemo(() => boardLabelDistribution(insights), [insights]);
  const groups = useMemo(
    () => (groupBySet ? groupBoardsBySet(visible, snapshot.boardSets) : []),
    [groupBySet, visible, snapshot.boardSets],
  );

  const selected = selectedId
    ? insights.find((item) => item.board.id === selectedId) ?? null
    : null;
  const selectedLists = useMemo(
    () =>
      selected
        ? buildListInsights(snapshot.lists, snapshot.cards, selected.board.id)
        : [],
    [selected, snapshot.lists, snapshot.cards],
  );

  /** 任务量最多的看板（横向对比） */
  const topBoards = useMemo(
    () =>
      [...insights]
        .filter((item) => item.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)
        .map((item) => ({
          label: item.board.title,
          value: item.total,
          color: boardColorValue(item.board.color),
        })),
    [insights],
  );

  /** 任务构成：已完成 / 在办 / 逾期 / 排班 */
  const composition = useMemo(() => {
    const done = insights.reduce((sum, item) => sum + item.completed, 0);
    const overdue = insights.reduce((sum, item) => sum + item.overdue, 0);
    const planned = insights.reduce((sum, item) => sum + item.open - item.overdue - item.dueThisWeek, 0);
    const dueSoon = insights.reduce((sum, item) => sum + item.dueThisWeek, 0);
    return [
      { label: '已完成', value: done, color: '#0f766e' },
      { label: '在办', value: planned, color: '#2f6fd0' },
      { label: '本周到期', value: dueSoon, color: '#e9a23b' },
      { label: '已逾期', value: overdue, color: '#b84a62' },
    ].filter((item) => item.value > 0);
  }, [insights]);

  return (
    <div className="page boards-page">
      <PageHeadBand
        eyebrow="看板管理 · 全局视角"
        title="全部看板"
        description="一个看板是一种视角。这里汇总所有看板的进度、风险与负载，支持搜索、筛选与排序。"
        readouts={[
          { label: '看板', value: overview.boardCount },
          { label: '任务', value: overview.taskCount },
          {
            label: '完成率',
            value: `${Math.round(overview.completionRate * 100)}%`,
          },
          {
            label: '逾期',
            value: overview.overdue,
            tone: overview.overdue > 0 ? 'danger' : 'muted',
          },
          {
            label: '停滞',
            value: overview.idleBoards,
            tone: overview.idleBoards > 0 ? 'accent' : 'muted',
          },
        ]}
        actions={
          <button type="button" className="btn btn-primary" onClick={openNewBoard}>
            <Icon name="plus" size={14} />
            新建看板
          </button>
        }
      />

      {snapshot.boards.length === 0 ? (
        <section className="boards-empty">
          <EmptyState
            icon={<Icon name="layout-grid" size={22} />}
            title="还没有任何看板"
            description="看板是潮线的基本容器：一个看板 = 一套列表 + 一组任务。先建一个，再往里放内容。"
            action={
              <button type="button" className="btn btn-primary" onClick={openNewBoard}>
                创建第一个看板
              </button>
            }
          />
        </section>
      ) : (
        <>
          {/* 概览图表：两个角度看清全局 */}
          <section className="boards-overview">
            <div className="team-panel chart-panel boards-chart">
              <header className="chart-panel-head">
                <div>
                  <h3>任务量分布</h3>
                  <p>各看板主任务数，点击卡片进入看板</p>
                </div>
                <span className="chart-panel-count">{topBoards.length} 个看板</span>
              </header>
              {topBoards.length > 0 ? (
                <BarChart data={topBoards} unit=" 个" />
              ) : (
                <p className="chart-empty">还没有任务，先去看板里加几条。</p>
              )}
            </div>

            <div className="team-panel chart-panel boards-chart">
              <header className="chart-panel-head">
                <div>
                  <h3>任务构成</h3>
                  <p>全部看板的任务状态分布</p>
                </div>
              </header>
              {composition.length > 0 ? (
                <DonutChart
                  data={composition}
                  centerTitle={`${overview.taskCount}`}
                  centerSubtitle="主任务"
                />
              ) : (
                <p className="chart-empty">暂无任务数据。</p>
              )}
            </div>

            <div className="team-panel chart-panel boards-chart">
              <header className="chart-panel-head">
                <div>
                  <h3>标签热力</h3>
                  <p>出现在看板上的标签及其覆盖的看板数</p>
                </div>
              </header>
              {labels.length > 0 ? (
                <div className="boards-label-cloud">
                  {labels.slice(0, 18).map((item) => (
                    <span
                      className="boards-label-chip"
                      key={item.label}
                      title={`${item.label}：${item.count} 个看板`}
                    >
                      {item.label}
                      <em>{item.count}</em>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="chart-empty">还没有标签。</p>
              )}
            </div>
          </section>

          {/* 工具条：搜索 + 筛选 + 排序 + 分组 */}
          <div className="boards-toolbar">
            <label className="boards-search">
              <Icon name="search" size={14} />
              <input
                type="search"
                value={keyword}
                placeholder="搜索看板名称、描述或标签"
                aria-label="搜索看板"
                onChange={(event) => setKeyword(event.target.value)}
              />
            </label>

            <div className="boards-filters" role="tablist" aria-label="看板筛选">
              {filterCounts.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.key}
                  className={`boards-filter${filter === item.key ? ' is-active' : ''}`}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                  <span>{item.count}</span>
                </button>
              ))}
            </div>

            <span className="grow" />

            <label className="boards-sort" title="排序方式">
              <Icon name="arrow-up-down" size={14} />
              <AppSelect
                className="boards-sort-select"
                value={sort}
                onChange={(event) => setSort(event.target.value as BoardSortKey)}
                aria-label="看板排序方式"
              >
                {BOARD_SORT_OPTIONS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </AppSelect>
              <Icon name="chevron-down" size={13} className="boards-sort-caret" />
            </label>

            <button
              type="button"
              role="switch"
              aria-checked={groupBySet}
              className={`boards-switch${groupBySet ? ' on' : ''}`}
              onClick={() => setGroupBySet((value) => !value)}
              title={groupBySet ? '取消按看板集分组' : '按看板集分组'}
            >
              <span className="boards-switch-track">
                <span className="boards-switch-knob" />
              </span>
              按看板集分组
            </button>
          </div>

          {visible.length === 0 ? (
            <section className="boards-empty">
              <EmptyState
                icon={<Icon name="search" size={22} />}
                title="没有匹配的看板"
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
            </section>
          ) : groupBySet ? (
            <section className="boards-groups">
              {groups.map((group) => (
                <div className="boards-group" key={group.key}>
                  <header className="boards-group-head">
                    <h2>{group.label}</h2>
                    <span>{group.insights.length} 个看板</span>
                  </header>
                  <div className="boards-grid">
                    {group.insights.map((insight) => (
                      <BoardManageCard
                        key={`${group.key}:${insight.board.id}`}
                        insight={insight}
                        onToggleStar={(target) => void toggleStar(target.id).catch(() => undefined)}
                        onOpenDetail={() => setSelectedId(insight.board.id)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ) : (
            <div className="boards-grid">
              {visible.map((insight) => (
                <BoardManageCard
                  key={insight.board.id}
                  insight={insight}
                  onToggleStar={(target) => void toggleStar(target.id).catch(() => undefined)}
                  onOpenDetail={() => setSelectedId(insight.board.id)}
                />
              ))}
              <NewBoardCard onClick={openNewBoard} />
            </div>
          )}
        </>
      )}

      {selected ? (
        <BoardDetailDialog
          insight={selected}
          lists={selectedLists}
          onClose={() => setSelectedId(null)}
          onToggleStar={(target) => void toggleStar(target.id).catch(() => undefined)}
        />
      ) : null}
    </div>
  );
}

/** 管理视角的看板卡片：进度条 + 预警 + 列负载 */
function BoardManageCard({
  insight,
  onToggleStar,
  onOpenDetail,
}: {
  insight: BoardInsight;
  onToggleStar: (board: Board) => void;
  onOpenDetail: () => void;
}) {
  const { board } = insight;
  const percent = Math.round(insight.completionRate * 100);
  const idle = insight.idleDays >= BOARD_IDLE_DAYS;

  return (
    <article
      className="boards-card"
      style={{ '--board-color': boardColorValue(board.color) } as React.CSSProperties}
    >
      <div className="boards-card-head">
        <span className="boards-card-dot" aria-hidden="true" />
        <h3 className="boards-card-title ellipsis" title={board.title}>
          {board.title}
        </h3>
        <button
          type="button"
          className={`boards-card-star${board.starred ? ' on' : ''}`}
          aria-label={board.starred ? '取消星标' : '加星标'}
          aria-pressed={board.starred}
          title={board.starred ? '取消星标' : '加星标'}
          onClick={() => onToggleStar(board)}
        >
          <Icon name={board.starred ? 'star-filled' : 'star'} size={14} />
        </button>
      </div>

      {board.description ? (
        <p className="boards-card-desc">{board.description}</p>
      ) : null}

      {/* 完成进度条 */}
      <div className="boards-progress" title={`完成 ${insight.completed} / ${insight.total}`}>
        <span className="boards-progress-fill" style={{ width: `${percent}%` }} />
        <span className="boards-progress-text">
          {insight.total === 0 ? '空看板' : `${percent}% 完成`}
        </span>
      </div>

      {/* 读数 */}
      <div className="boards-card-stats">
        <span title="主任务总数">
          <Icon name="layers" size={12} />
          {insight.total}
        </span>
        <span title="已完成">
          <Icon name="check-circle" size={12} />
          {insight.completed}
        </span>
        {insight.overdue > 0 ? (
          <span className="is-danger" title="已逾期未完成">
            <Icon name="flag" size={12} />
            {insight.overdue}
          </span>
        ) : null}
        {insight.stale > 0 ? (
          <span className="is-warn" title="积压（超过 30 天未完成）">
            <Icon name="clock" size={12} />
            {insight.stale}
          </span>
        ) : null}
        {insight.inBoardSet ? (
          <span title="已加入看板集">
            <Icon name="layers" size={12} />
            {insight.boardSetIds.length}
          </span>
        ) : null}
      </div>

      {/* 预警条 */}
      {insight.overdue > 0 || idle || insight.total === 0 ? (
        <div className="boards-card-flags">
          {insight.overdue > 0 ? (
            <span className="is-danger">{insight.overdue} 条逾期</span>
          ) : null}
          {insight.stale > 0 ? (
            <span className="is-warn">{insight.stale} 条积压</span>
          ) : null}
          {idle ? <span className="is-muted">{insight.idleDays} 天没动</span> : null}
          {insight.total === 0 ? <span className="is-muted">还没有任务</span> : null}
        </div>
      ) : null}

      <div className="boards-card-foot">
        <span className="boards-card-time">更新于 {formatRelativeTime(insight.lastActivityAt)}</span>
        <button type="button" className="boards-card-detail" onClick={onOpenDetail}>
          详情 →
        </button>
      </div>
    </article>
  );
}

/** 看板详情弹窗：列负载 + 标签 + 估算工时 */
function BoardDetailDialog({
  insight,
  lists,
  onClose,
  onToggleStar,
}: {
  insight: BoardInsight;
  lists: ReturnType<typeof buildListInsights>;
  onClose: () => void;
  onToggleStar: (board: Board) => void;
}) {
  const { board } = insight;
  return (
    <Modal
      title={board.title}
      subtitle={board.description || '这个看板还没有说明。'}
      width="wide"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className={`btn btn-ghost btn-sm${board.starred ? ' is-starred' : ''}`}
            onClick={() => onToggleStar(board)}
          >
            <Icon name={board.starred ? 'star-filled' : 'star'} size={13} />
            {board.starred ? '取消星标' : '加星标'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="boards-detail-readouts">
        <div>
          <strong>{insight.total}</strong>
          <span>主任务</span>
        </div>
        <div>
          <strong>{insight.completed}</strong>
          <span>已完成</span>
        </div>
        <div>
          <strong>{insight.open}</strong>
          <span>在办</span>
        </div>
        <div>
          <strong className={insight.overdue > 0 ? 'is-danger' : ''}>{insight.overdue}</strong>
          <span>逾期</span>
        </div>
        <div>
          <strong>{insight.subtaskCount}</strong>
          <span>子任务</span>
        </div>
        <div>
          <strong>{insight.listCount}</strong>
          <span>列表</span>
        </div>
      </div>

      {lists.length > 0 ? (
        <section className="boards-detail-section">
          <h3>列负载</h3>
          <ul className="boards-lists">
            {lists.map((item) => (
              <li key={item.list.id}>
                <span className="boards-list-title">{item.list.title}</span>
                <span className="boards-list-bar">
                  <span
                    className="boards-list-fill"
                    style={{
                      width: `${item.total === 0 ? 0 : (item.completed / item.total) * 100}%`,
                    }}
                  />
                </span>
                <span className="boards-list-count">
                  {item.completed}/{item.total}
                </span>
                {item.overWip > 0 ? (
                  <span className="boards-list-wip" title={`超出 WIP 上限 ${item.overWip} 条`}>
                    超 {item.overWip}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {insight.labels.length > 0 ? (
        <section className="boards-detail-section">
          <h3>标签</h3>
          <div className="boards-label-cloud">
            {insight.labels.map((label) => (
              <span className="boards-label-chip" key={label}>
                {label}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {insight.estimatedMinutes > 0 || insight.actualMinutes > 0 ? (
        <section className="boards-detail-section">
          <h3>工时</h3>
          <p className="boards-detail-hours">
            预估 {formatMinutes(insight.estimatedMinutes)} · 实际{' '}
            {formatMinutes(insight.actualMinutes)}
          </p>
        </section>
      ) : null}

      <p className="boards-detail-time">最近更新 {formatRelativeTime(insight.lastActivityAt)}</p>
    </Modal>
  );
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} 小时`;
}
