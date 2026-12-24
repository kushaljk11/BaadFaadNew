/**
 * @fileoverview The groups you belong to. Tapping one opens who pays who.
 * @module pages/group/Group
 */

import { useState, useEffect } from "react";
import { FaPlus, FaUserFriends, FaChevronRight } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import DashboardShell from "../../components/layout/Dashboard/DashboardShell";
import api from "../../config/config";
import { EmptyState, ErrorBanner, SkeletonCard } from "../../components/common/primitives";
import { Face, Faces, PageTitle } from "../../components/common/kit";
import LoadingButton from "../../components/common/LoadingButton";
import { t } from "../../utills/i18n";

export default function Group() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const userData = JSON.parse(localStorage.getItem("user") || "{}");
        const userId = userData._id || userData.id;
        let all = [];
        for (let page = 1, pages = 1; page <= pages; page += 1) {
          const { data: payload } = await api.get("/groups", { params: { page, limit: 100 } });
          all = all.concat(Array.isArray(payload) ? payload : payload.data || payload.groups || []);
          pages = payload.pagination?.totalPages || 1;
        }
        if (userId) {
          all = all.filter((g) => {
            const createdBy = g.createdBy?._id || g.createdBy?.id || g.createdBy || "";
            if (String(createdBy) === String(userId)) return true;
            const members = g.members || [];
            return members.some((m) => String(m?._id || m?.id || m) === String(userId));
          });
        }
        setGroups(all);
      } catch (err) {
        console.error("Failed to fetch groups:", err);
        setFailed(true);
      } finally {
        setLoading(false);
      }
    };
    fetchGroups();
  }, [attempt]);

  return (
    <DashboardShell>
      <PageTitle title={t("My groups")}>
        {t("For flatmates, trips and friends you often share costs with.")}
      </PageTitle>

      {failed && (
        <ErrorBanner
          message={t("We could not load your groups. Check your internet and try again.")}
          onRetry={() => { setLoading(true); setFailed(false); setAttempt((n) => n + 1); }}
        />
      )}

      {loading ? (
        <div className="space-y-3"><SkeletonCard lines={2} /><SkeletonCard lines={2} /></div>
      ) : groups.length === 0 ? (
        !failed && (
          <div className="card">
            <EmptyState
              icon={FaUserFriends}
              art="friends"
              heading={t("No groups yet")}
              description={t("Make a group once, and find its bill and payments here any time.")}
            />
          </div>
        )
      ) : (
        <ul className="space-y-3">
          {groups.map((group) => {
            const id = group.id || group._id;
            const members = group.members || [];
            const names = members.map((m) => m?.name || m?.fullName || m?.email).filter(Boolean);
            const count = members.length || 1;
            return (
              <li key={id}>
                <Link to={`/group/${id}/settlement`} className="card flex items-center gap-4 transition-colors hover:border-leaf">
                  <Face name={group.name || "Group"} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold leading-snug wrap-break-word">{group.name}</span>
                    <span className="block text-sm text-muted">{count === 1 ? t("1 person") : t("{0} people", [count])}</span>
                    {names.length > 0 && <span className="mt-2 block sm:hidden"><Faces names={names} /></span>}
                  </span>
                  {names.length > 0 && <span className="hidden sm:block"><Faces names={names} /></span>}
                  <FaChevronRight className="shrink-0 text-leaf" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && (
        <LoadingButton fullWidth size="lg" icon={<FaPlus aria-hidden="true" />} onClick={() => navigate("/split/create?type=group")}>
          {t("Make a new group")}
        </LoadingButton>
      )}
    </DashboardShell>
  );
}
