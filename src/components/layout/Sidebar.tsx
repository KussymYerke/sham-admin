import React, { useMemo } from "react";
import {
  ChartBarIcon,
  FolderIcon,
  BuildingOffice2Icon,
  AcademicCapIcon,
  ClipboardDocumentCheckIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import type { PageKey } from "../../App";
import { useI18n } from "../../i18n/i18n";
import { useAuth } from "../../context/AuthContext";

type SidebarProps = {
  currentPage: PageKey;
  onChangePage: (page: PageKey) => void;
};

const NAV_ITEMS: {
  key: PageKey;
  labelKey: string;
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}[] = [
  { key: "dashboard", labelKey: "nav.dashboard", Icon: ChartBarIcon },
  { key: "orders", labelKey: "nav.orders", Icon: FolderIcon },
  { key: "classes", labelKey: "nav.classes", Icon: BuildingOffice2Icon },
  { key: "teachers", labelKey: "nav.teachers", Icon: AcademicCapIcon },
  {
    key: "assessments",
    labelKey: "nav.assessments",
    Icon: ClipboardDocumentCheckIcon,
  },
  { key: "risk", labelKey: "nav.risk", Icon: ExclamationTriangleIcon },
];

const getItemsForRole = (role: string | null) => {
  if (role === "deputy") {
    return NAV_ITEMS; // Завуч видит всё
  }

  if (role === "teacher") {
    return NAV_ITEMS.filter((i) =>
      ["dashboard", "classes", "assessments", "risk"].includes(i.key)
    );
  }

  if (role === "class_teacher") {
    // Классрук: только свой класс (дашборд) и риски
    return NAV_ITEMS.filter((i) => ["dashboard", "risk"].includes(i.key));
  }

  if (role === "psychologist") {
    return NAV_ITEMS.filter((i) => ["dashboard", "classes", "risk"].includes(i.key));
  }

  return NAV_ITEMS.filter((i) => ["dashboard"].includes(i.key));
};

export const Sidebar: React.FC<SidebarProps> = ({ currentPage, onChangePage }) => {
  const { t } = useI18n();
  const { role, className } = useAuth();
  const year = new Date().getFullYear().toString();

  const items = useMemo(() => getItemsForRole(role), [role]);

  const roleLabel =
    role === "deputy"
      ? "Завуч"
      : role === "teacher"
      ? "Учитель"
      : role === "class_teacher"
      ? `Классрук${className ? " · " + className : ""}`
      : role === "psychologist"
      ? "Психолог"
      : "";

  return (
    <aside className="hidden md:flex md:flex-col w-64 bg-slate-950/55 backdrop-blur-xl border-r border-slate-800/60 p-4">
      <div className="mb-8 flex items-center gap-3">
        <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-primary-500 to-accent-500 flex items-center justify-center shadow-soft">
          <span className="text-xl font-bold">Ш</span>
        </div>
        <div>
          <div className="text-sm uppercase tracking-[0.16em] text-slate-400">
            {t("app.schoolLabel")}
          </div>
          <div className="text-base font-semibold">{t("app.brand")}</div>
        </div>
      </div>

      <nav className="space-y-1">
        {items.map((item) => {
          const isActive = currentPage === item.key;
          const Icon = item.Icon;
          return (
            <button
              key={item.key}
              onClick={() => onChangePage(item.key)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm transition
              ${
                isActive
                  ? "bg-primary-600 text-white shadow-soft"
                  : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <span className="h-5 w-5">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="truncate">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto pt-6 text-xs text-slate-500">
        {t("nav.footer").replace("{year}", year)}

        {role && (
          <div className="mt-2 text-[10px] text-slate-500/80">Роль: {roleLabel}</div>
        )}
      </div>
    </aside>
  );
};
