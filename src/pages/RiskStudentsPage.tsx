// src/pages/RiskStudentsPage.tsx
import React, { useEffect, useMemo, useState } from "react";
import { calculateRiskScore, getRiskLevel, type RiskLevel } from "../data/riskUtils";
import { STUDENTS } from "../data/students";
import { useI18n } from "../i18n/i18n";
import { useAuth } from "../context/AuthContext";
import { VISIBLE_SUBJECTS, getSubjectByCode } from "../data/subjects";
import {
  calculateSubjectRiskScore,
  getSubjectGrade,
  getSubjectTrend,
} from "../utils/subjectGrades";
import { expandSubjectsAtRisk, isSubjectInRisk } from "../utils/subjects";
import {
  actionTypeLabel,
  countActiveActionsByStudent,
  createAction,
  type ActionType,
} from "../data/actions";

type RiskStudentsPageProps = {
  onSelectStudent: (id: string) => void;
  forcedClassName?: string | null;
  initialMode?: "class" | "subject";
};

const riskColorClass: Record<RiskLevel, string> = {
  none: "bg-slate-500/10 text-slate-300 border border-slate-600/40",
  low: "bg-emerald-500/10 text-emerald-300 border border-emerald-500/40",
  medium: "bg-amber-500/10 text-amber-300 border border-amber-500/40",
  high: "bg-red-500/10 text-red-300 border border-red-500/40",
};

const riskLabel: Record<RiskLevel, string> = {
  none: "Норма",
  low: "Низкий риск",
  medium: "Орташа риск",
  high: "Жоғары риск",
};

export const RiskStudentsPage: React.FC<RiskStudentsPageProps> = ({
  onSelectStudent,
  forcedClassName = null,
  initialMode,
}) => {
  const { t } = useI18n();
  const { role, className: authClassName, selectedSubject, setSelectedSubject } = useAuth();

  const effectiveForcedClassName = forcedClassName ?? (role === "class_teacher" ? authClassName : null);

  const [viewMode, setViewMode] = useState<"class" | "subject">(
    initialMode ?? (role === "teacher" ? "subject" : role === "class_teacher" ? "class" : "class")
  );

  const canCreateActions =
    role === "deputy" || (role === "class_teacher" && viewMode === "class");

  useEffect(() => {
    if (initialMode) setViewMode(initialMode);
  }, [initialMode]);

  const [selectedClass, setSelectedClass] = useState<string | "all">(
    effectiveForcedClassName ?? "all"
  );
  const [query, setQuery] = useState<string>("");
  const [riskFilter, setRiskFilter] = useState<RiskLevel | "all">("all");
  const [sortKey, setSortKey] = useState<"risk" | "abs" | "grade">("risk");

  useEffect(() => {
    if (effectiveForcedClassName) setSelectedClass(effectiveForcedClassName);
  }, [effectiveForcedClassName]);

  // in subject mode we need a subject
  useEffect(() => {
    if (viewMode === "subject" && !selectedSubject) {
      setSelectedSubject(VISIBLE_SUBJECTS[0]?.code ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  // tiny local tick to force re-render after localStorage writes
  const [actionsTick, setActionsTick] = useState(0);
  const activeActionsCountByStudent = useMemo(
    () => countActiveActionsByStudent(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actionsTick]
  );

  const [actionModal, setActionModal] = useState<
    | null
    | {
        studentId: string;
        studentName: string;
      }
  >(null);
  const [actionType, setActionType] = useState<ActionType>("PARENT_CONTACT");
  const [actionAssignee, setActionAssignee] = useState<string>("Классрук");
  const [actionDue, setActionDue] = useState<string>("");
  const [actionNote, setActionNote] = useState<string>("");

  const effectiveSelectedClass = effectiveForcedClassName ?? selectedClass;
  const subjectCode = selectedSubject ?? VISIBLE_SUBJECTS[0]?.code ?? null;

  const classOptions = useMemo(() => {
    const set = new Set(STUDENTS.map((s) => s.className));
    return Array.from(set).sort();
  }, []);


  const riskStudents = useMemo(() => {
    const q = query.trim().toLowerCase();

    const pool = STUDENTS.filter((s) =>
      effectiveSelectedClass === "all" ? true : s.className === effectiveSelectedClass
    );

    const base =
      viewMode === "subject"
        ? pool
            .map((s) => {
              if (!subjectCode) {
                return { ...s, riskScore: 0, riskLevel: "none" as RiskLevel };
              }
              const subjScore = calculateSubjectRiskScore(s, subjectCode);
              const lvl = getRiskLevel(subjScore);
              const grade = getSubjectGrade(s, subjectCode);
              const tr = getSubjectTrend(s, subjectCode);
              return {
                ...s,
                riskScore: subjScore,
                riskLevel: lvl,
                subjectGrade: grade,
                subjectTrend: tr,
                subjectExplicitRisk: isSubjectInRisk(s.subjectsAtRisk, subjectCode),
              };
            })
            .filter((s) => s.riskLevel !== "none")
        : pool
            .filter((s) => getRiskLevel(calculateRiskScore(s)) !== "none")
            .map((s) => {
              const score = calculateRiskScore(s);
              const level = getRiskLevel(score);
              return { ...s, riskScore: score, riskLevel: level };
            });

    const filtered = base
      .filter((s) => (riskFilter === "all" ? true : s.riskLevel === riskFilter))
      .filter((s) => {
        if (!q) return true;
        return s.fullName.toLowerCase().includes(q) || s.className.toLowerCase().includes(q);
      });

    const sorted = [...filtered].sort((a: any, b: any) => {
      if (sortKey === "risk") return b.riskScore - a.riskScore;
      if (sortKey === "abs") return b.unexcusedAbsences - a.unexcusedAbsences;
      if (viewMode === "subject") return (a.subjectGrade ?? 5) - (b.subjectGrade ?? 5);
      return a.avgGrade - b.avgGrade; // lower grade = higher priority
    });

    return sorted;
  }, [effectiveSelectedClass, query, riskFilter, sortKey, viewMode, subjectCode]);

  const openActionModal = (studentId: string, studentName: string) => {
    setActionModal({ studentId, studentName });
    setActionType("PARENT_CONTACT");
    setActionAssignee("Классрук");
    setActionDue("");
    setActionNote("");
  };

  const submitAction = () => {
    if (!actionModal) return;
    createAction({
      studentId: actionModal.studentId,
      type: actionType,
      assignee: actionAssignee,
      dueDate: actionDue ? actionDue : null,
      note: actionNote,
    });
    setActionsTick((x) => x + 1);
    setActionModal(null);
  };

  return (
    <div className="space-y-6">
      {/* Header + фильтр по классу */}
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-semibold tracking-tight text-slate-50">
            {t("risk.title", "Ученики в группе риска")}
          </h2>
          <p className="text-sm text-slate-400 max-w-2xl">
            {t(
              "risk.subtitle",
              "AI-мониторинг отмечает учеников с падающими оценками, пропусками и другими тревожными сигналами."
            )}
          </p>
        </div>

        <div className="ui-panel p-3 md:p-4 flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
          {role === "class_teacher" && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setViewMode("class")}
                className={"ui-tab " + (viewMode === "class" ? "ui-tab-active" : "ui-tab-inactive")}
              >
                По классу
              </button>
              <button
                onClick={() => setViewMode("subject")}
                className={"ui-tab " + (viewMode === "subject" ? "ui-tab-active" : "ui-tab-inactive")}
              >
                По предмету
              </button>
            </div>
          )}

          <div className="flex-1">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full ui-input"
              placeholder={t("risk.search", "Поиск: имя или класс")}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">{t("risk.classFilter", "Сынып:")}</span>

            {effectiveForcedClassName ? (
              <div className="px-3 py-2 rounded-xl bg-slate-900/60 border border-slate-700/60 text-xs text-slate-200">
                {effectiveForcedClassName}
              </div>
            ) : (
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value as any)}
                className="ui-select"
              >
                <option value="all">{t("risk.allClasses", "Барлық сыныптар")}</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            )}
          </div>

          {viewMode === "subject" && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Предмет:</span>
              <select
                value={subjectCode ?? ""}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="ui-select"
              >
                {VISIBLE_SUBJECTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.nameRu}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Сорт:</span>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as any)}
              className="ui-select"
            >
              <option value="risk">Риск</option>
              <option value="abs">Себепсіз</option>
              <option value="grade">{viewMode === "subject" ? "Оценка" : "Орта баға"}</option>
            </select>
          </div>

          <div className="flex items-center gap-1">
            {( ["all", "high", "medium", "low"] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setRiskFilter(lvl as any)}
                className={
                  "ui-tab " +
                  (riskFilter === lvl ? "ui-tab-active" : "ui-tab-inactive")
                }
                title={lvl}
              >
                {lvl === "all" ? "Все" : riskLabel[lvl as RiskLevel]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="ui-kpi">
          <p className="ui-kpi-label">
            {t("risk.count", "Группа риска")}
          </p>
          <p className="ui-kpi-value">
            {riskStudents.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {effectiveSelectedClass === "all"
              ? t("risk.countHintAll", "Барлық сыныптар бойынша")
              : t("risk.countHintClass", "Таңдалған сынып бойынша")}
          </p>
        </div>

        <div className="ui-kpi">
          <p className="ui-kpi-label">
            {t("risk.high", "Жоғары риск")}
          </p>
          <p className="mt-1 text-2xl font-semibold text-red-300">
            {riskStudents.filter((s) => s.riskLevel === "high").length}
          </p>
        </div>

        <div className="ui-kpi">
          <p className="ui-kpi-label">
            {t("risk.medium", "Орташа риск")}
          </p>
          <p className="mt-1 text-2xl font-semibold text-amber-200">
            {riskStudents.filter((s) => s.riskLevel === "medium").length}
          </p>
        </div>
      </div>

      {/* Таблица / список */}
      <div className="ui-panel overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-3 text-xs uppercase tracking-wide text-slate-400 bg-slate-900/80 border-b border-slate-800">
          <div className="col-span-3">{t("risk.student", "Оқушы")}</div>
          <div className="col-span-1 text-center">
            {t("risk.class", "Сынып")}
          </div>
          <div className="col-span-1 text-center">
            {viewMode === "subject"
              ? t("risk.subjGrade", "Оценка (предмет)")
              : t("risk.avgGrade", "Орта баға")}
          </div>
          <div className="col-span-1 text-center">
            {viewMode === "subject"
              ? t("risk.subjTrend", "Тренд (предмет)")
              : t("risk.trend", "Тренд")}
          </div>
          <div className="col-span-2 text-center">
            {t("risk.absences", "Қатыспау")}
          </div>
          <div className="col-span-2 text-center">
            {viewMode === "subject"
              ? t("risk.subject", "Предмет")
              : t("risk.subjects", "Қиын пәндер")}
          </div>
          <div className="col-span-2 text-center">
            {t("risk.level", "Риск деңгейі")}
          </div>
        </div>

        <div className="divide-y divide-slate-800">
          {riskStudents.length === 0 && (
            <div className="px-4 py-6 text-sm text-slate-400 text-center">
              {t(
                "risk.empty",
                "Бұл фильтр бойынша тәуекел тобында оқушылар жоқ."
              )}
            </div>
          )}

          {riskStudents.map((s) => (
            <div
              key={s.id}
              onClick={() => onSelectStudent(s.id)}
              className="px-4 py-4 hover:bg-slate-900/60 transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 items-center cursor-pointer"
            >
              {/* Имя + гендер */}
              <div className="md:col-span-3">
                <p className="text-sm font-medium text-slate-50 underline-offset-2 hover:underline">
                  {s.fullName}
                </p>
                <p className="text-xs text-slate-400">
                  {s.gender === "male" ? "Ұл бала" : "Қыз бала"}
                </p>
              </div>

              {/* Класс */}
              <div className="md:col-span-1 text-sm text-slate-200 md:text-center">
                {s.className}
              </div>

              {/* Средний балл */}
              <div className="md:col-span-1 text-sm md:text-center">
                <span className="font-semibold text-slate-50">
                  {(viewMode === "subject"
                    ? (s as any).subjectGrade ?? getSubjectGrade(s as any, subjectCode ?? "")
                    : s.avgGrade
                  ).toFixed(1)}
                </span>
                <span className="text-xs text-slate-400 ml-1">/ 5.0</span>
              </div>

              {/* Тренд */}
              <div className="md:col-span-1 text-sm md:text-center">
                {(() => {
                  const tr =
                    viewMode === "subject"
                      ? (s as any).subjectTrend ?? getSubjectTrend(s as any, subjectCode ?? "")
                      : s.gradeTrend;
                  return (
                    <span
                      className={
                        tr > 0
                          ? "text-emerald-400"
                          : tr < 0
                          ? "text-red-400"
                          : "text-slate-300"
                      }
                    >
                      {tr > 0 ? "+" : ""}
                      {tr.toFixed(1)}
                    </span>
                  );
                })()}
              </div>

              {/* Пропуски */}
              <div className="md:col-span-2 text-xs md:text-center text-slate-200">
                <span className="inline-flex items-center justify-center rounded-full bg-slate-800/80 px-2 py-1 mr-2">
                  {t("risk.abs.total", "Барлығы")}: {s.absences}
                </span>
                <span className="inline-flex items-center justify-center rounded-full bg-red-500/10 text-red-300 border border-red-500/30 px-2 py-1">
                  {t("risk.abs.unexcused", "Себепсіз")}: {s.unexcusedAbsences}
                </span>
              </div>

              {/* Предметы риска */}
              <div className="md:col-span-2 flex flex-wrap gap-1">
                {(() => {
                  if (viewMode === "subject") {
                    const meta = subjectCode ? getSubjectByCode(subjectCode) : null;
                    const label = meta?.nameRu || subjectCode || "...";
                    const exp = (s as any).subjectExplicitRisk ? " · отметка риска" : "";
                    return (
                      <span className="text-xs px-2 py-1 rounded-full bg-indigo-500/10 text-indigo-200 border border-indigo-500/30">
                        {label}{exp}
                      </span>
                    );
                  }

                  const codes = expandSubjectsAtRisk((s as any).subjectsAtRisk ?? []);
                  if (codes.length === 0) {
                    return (
                      <span className="text-xs text-slate-500">
                        {t("risk.noSubjects", "Қиын пәндер жоқ")}
                      </span>
                    );
                  }
                  return codes.map((code) => {
                    const meta = getSubjectByCode(code);
                    return (
                      <span
                        key={code}
                        className="text-xs px-2 py-1 rounded-full bg-indigo-500/10 text-indigo-200 border border-indigo-500/30"
                      >
                        {meta?.nameRu || code}
                      </span>
                    );
                  });
                })()}
              </div>

              {/* Уровень риска */}
              <div className="md:col-span-2 flex md:justify-center">
                <span
                  className={
                    "inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium " +
                    riskColorClass[s.riskLevel]
                  }
                >
                  {riskLabel[s.riskLevel]}
                  <span className="ml-2 text-[10px] text-slate-300/80">
                    score: {s.riskScore}
                  </span>
                </span>
              </div>

              {/* Control / actions quick */}
              <div className="md:col-span-12 flex items-center justify-between gap-2 pt-1 md:pt-0">
                <div className="text-xs text-slate-400">
                  {(activeActionsCountByStudent[s.id] ?? 0) > 0 ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-indigo-400" />
                      На контроле · активных действий: {activeActionsCountByStudent[s.id]}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-slate-600" />
                      Без контроля
                    </span>
                  )}
                </div>

                {canCreateActions && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openActionModal(s.id, s.fullName);
                    }}
                    className="ui-btn-primary rounded-full px-3 py-1.5 text-xs"
                  >
                    + Действие
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick action modal */}
      {actionModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="w-full max-w-lg ui-panel p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Новое действие
                </h3>
                <p className="text-sm text-slate-300">
                  {actionModal.studentName}
                </p>
              </div>
              <button
                onClick={() => setActionModal(null)}
                className="text-slate-400 hover:text-slate-100 text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Тип</label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as ActionType)}
                  className="w-full ui-select"
                >
                  {(
                    [
                      "PARENT_CONTACT",
                      "TALK_STUDENT",
                      "ASSIGN_CLASS_TEACHER",
                      "ASSIGN_SUBJECT_TEACHER",
                      "REFERRAL_PSYCHOLOGIST",
                      "STUDY_SUPPORT",
                      "OTHER",
                    ] as ActionType[]
                  ).map((k) => (
                    <option key={k} value={k}>
                      {actionTypeLabel[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Кому</label>
                <input
                  value={actionAssignee}
                  onChange={(e) => setActionAssignee(e.target.value)}
                  className="w-full ui-input"
                  placeholder="Напр: Классрук / Учитель математики"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Срок (опц.)</label>
                <input
                  type="date"
                  value={actionDue}
                  onChange={(e) => setActionDue(e.target.value)}
                  className="w-full ui-input"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Комментарий</label>
              <textarea
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                className="w-full ui-textarea"
                placeholder="Что нужно сделать и почему"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setActionModal(null)}
                className="ui-btn-secondary rounded-full px-4 py-1.5 text-sm"
              >
                Отмена
              </button>
              <button
                onClick={submitAction}
                className="ui-btn-primary rounded-full px-4 py-1.5 text-sm"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
