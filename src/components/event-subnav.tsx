import Link from "next/link";
import {
  Command,
  FileSearch,
  Gift,
  LayoutList,
  MonitorPlay,
  Settings2,
  Ticket,
  Trophy,
} from "lucide-react";

type EventTab =
  | "overview"
  | "prizes"
  | "coupons"
  | "settings"
  | "results"
  | "audit";

type Props = {
  eventId: string;
  active: EventTab;
  status?: "DRAFT" | "READY" | "LOCKED" | "RUNNING" | "COMPLETED" | "ARCHIVED";
  presentationToken?: string | null;
};

export function EventSubnav({
  eventId,
  active,
  status,
  presentationToken,
}: Props) {
  const canEditSettings = !status || status === "DRAFT" || status === "READY";
  const canOperate = status === "LOCKED" || status === "RUNNING";
  const canPresent =
    status === "LOCKED" ||
    status === "RUNNING" ||
    status === "COMPLETED" ||
    status === "ARCHIVED";

  const tabs = [
    {
      key: "overview" as const,
      label: "Ringkasan & Kesiapan",
      href: `/events/${eventId}`,
      icon: LayoutList,
      show: true,
    },
    {
      key: "prizes" as const,
      label: "Hadiah",
      href: `/events/${eventId}/prizes`,
      icon: Gift,
      show: true,
    },
    {
      key: "coupons" as const,
      label: "Kupon",
      href: `/events/${eventId}/coupons`,
      icon: Ticket,
      show: true,
    },
    {
      key: "settings" as const,
      label: "Pengaturan",
      href: `/events/${eventId}/settings`,
      icon: Settings2,
      show: canEditSettings,
    },
    {
      key: "results" as const,
      label: "Hasil & Penutupan",
      href: `/events/${eventId}/results`,
      icon: Trophy,
      show: true,
    },
    {
      key: "audit" as const,
      label: "Jejak Audit",
      href: `/events/${eventId}/audit`,
      icon: FileSearch,
      show: true,
    },
  ];

  return (
    <div className="event-subnav-bar">
      <nav aria-label="Menu acara" className="event-subnav-tabs">
        {tabs
          .filter((tab) => tab.show)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.key === active;
            return (
              <Link
                aria-current={isActive ? "page" : undefined}
                className={`event-subnav-link ${isActive ? "active" : ""}`}
                href={tab.href}
                key={tab.key}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
      </nav>
      {(canOperate || canPresent) && (
        <div className="event-subnav-quick">
          {canOperate && (
            <Link
              className="event-subnav-pill operator"
              href={`/operator/${eventId}`}
            >
              <Command size={14} />
              <span>Konsol Operator</span>
            </Link>
          )}
          {canPresent && (
            <Link
              className="event-subnav-pill presentation"
              href={
                presentationToken
                  ? `/presentation/${eventId}?token=${encodeURIComponent(presentationToken)}`
                  : `/presentation/${eventId}`
              }
              target="_blank"
            >
              <MonitorPlay size={14} />
              <span>Layar Big Screen</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
