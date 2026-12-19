"use client";

import { Plus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { DailyAdvice } from "@/components/advice/DailyAdvice";
import { CategoryIcon } from "@/components/categories/CategoryIcon";
import { CompletedSection } from "@/components/home/CompletedSection";
import { HomeSidePanel } from "@/components/home/HomeSidePanel";
import { PendingSection } from "@/components/home/PendingSection";
import { TaskSearch } from "@/components/home/TaskSearch";
import { TaskSection } from "@/components/home/TaskSection";
import { PageHeader } from "@/components/layout/PageHeader";
import { useRefreshOnNewAdvice } from "@/components/sync/LiveSync";
import { TaskBoard, TaskRows, useTaskBoard } from "@/components/tasks/TaskBoard";
import type { Bilingual } from "@/lib/advice";
import { useT } from "@/lib/i18n/locale-context";
import {
  partitionTasks,
  sortByDateAndPriority,
  sortCompletedToday,
} from "@/lib/tasks";
import type { Category, Task } from "@/lib/types";

type HomeContentProps = {
  userName: string;
  hour: number;
  today: string;
  dayOfYear: number;
  /** All pending tasks; sections are derived client-side so moves are instant */
  tasks: Task[];
  completedToday: Task[];
  categories: Category[];
  /** Consejo de inicio del día, o null si todavía no hay ninguno generado. */
  advice: Bilingual | null;
};

export function HomeContent(props: HomeContentProps) {
  // The home advice comes from the server components; the board refetches
  // itself on change notices, so only new advice refreshes the route.
  useRefreshOnNewAdvice();

  return (
    <TaskBoard
      scope={{ kind: "home" }}
      categories={props.categories}
      today={props.today}
      initialTasks={props.tasks}
      initialCompletedToday={props.completedToday}
    >
      <HomeSections {...props} />
    </TaskBoard>
  );
}

function HomeSections({
  userName,
  hour,
  today,
  dayOfYear,
  categories,
  advice,
}: HomeContentProps) {
  const t = useT();
  const board = useTaskBoard();

  const greeting =
    hour < 12
      ? t.home.greetingMorning
      : hour < 19
        ? t.home.greetingAfternoon
        : t.home.greetingEvening;

  const { pending, upcoming } = partitionTasks(board.tasks, today);
  const completedToday = sortCompletedToday(board.completedToday);
  const success = completedToday.filter((task) => task.status === "yes").length;
  const failure = completedToday.filter((task) => task.status === "no").length;

  return (
    // `relative`: el panel lateral se coloca en el margen respecto a este bloque
    <div className="relative space-y-6" data-testid="home">
      <PageHeader
        title={`${greeting}${userName ? `, ${userName.split(" ")[0]}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            <TaskSearch />
            <Button onClick={() => board.openNewTask()} data-testid="new-task">
              <Plus className="size-4" />
              {t.tasks.newTask}
            </Button>
          </div>
        }
      />

      <DailyAdvice advice={advice} dayOfYear={dayOfYear} />

      <PendingSection
        pending={pending}
        success={success}
        failure={failure}
      />

      <CompletedSection scope="userDay" categories={categories} />

      <TaskSection
        id="upcoming"
        title={t.home.upcoming}
        count={upcoming.length}
        emptyMessage={t.home.emptyUpcoming}
        defaultOpen={false}
      >
        <TaskRows tasks={upcoming} />
      </TaskSection>

      {categories.map((category) => {
        const categoryTasks = sortByDateAndPriority(
          board.tasks.filter((task) => task.category_id === category.id)
        );
        return (
          <TaskSection
            key={category.id}
            id={`cat-${category.id}`}
            title={
              <>
                <CategoryIcon
                  icon={category.icon}
                  color={category.color}
                  className="size-4 shrink-0"
                />
                <span className="truncate">
                  {category.is_default ? t.categories.general : category.name}
                </span>
              </>
            }
            accentColor={category.color}
            count={categoryTasks.length}
            emptyMessage={t.home.emptyList}
            defaultOpen={false}
          >
            <TaskRows tasks={categoryTasks} />
          </TaskSection>
        );
      })}

      <HomeSidePanel
        today={today}
        success={success}
        failure={failure}
        pending={pending.length}
      />
    </div>
  );
}
