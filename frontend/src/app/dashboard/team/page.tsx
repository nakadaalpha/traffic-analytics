'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  Trash2,
  AlertCircle,
  Building2,
  Layers,
  Eye,
  Pencil,
  RotateCw,
} from 'lucide-react';
import { useProject } from '@/context/ProjectContext';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  SegmentedControl,
  Select,
  SkeletonCard,
  useToast,
} from '@/components/ui';

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: 'owner' | 'editor' | 'viewer';
  name: string;
  email: string;
  username: string;
  createdAt?: string;
  isOwner?: boolean;
}

export default function TeamRbacPage() {
  const { currentProject, projects, selectProject, loading: projectLoading } = useProject();
  const toast = useToast();

  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'owner' | 'editor' | 'viewer'>('all');

  // Invite Modal State
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Role Update & Removal State
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null);
  const [memberPendingRemoval, setMemberPendingRemoval] = useState<ProjectMember | null>(null);

  const isCurrentUserOwner = !currentProject?.role || currentProject.role === 'owner';

  const fetchMembers = useCallback(async (pid: string) => {
    try {
      setLoadingMembers(true);
      const res = await fetch(`/api/track/projects/${pid}/members`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        setMembers(json.data || []);
      } else {
        setMembers([]);
      }
    } catch (err) {
      console.warn('[TeamRbacPage] Failed to fetch members:', err);
      setMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    if (currentProject?.id) {
      fetchMembers(currentProject.id);
    } else {
      setMembers([]);
    }
  }, [currentProject?.id, fetchMembers]);

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProject || !inviteIdentifier.trim()) return;

    try {
      setIsInviting(true);
      setInviteError(null);
      const res = await fetch(`/api/track/projects/${currentProject.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          identifier: inviteIdentifier.trim(),
          role: inviteRole,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Gagal menambahkan anggota tim.');
      }

      setShowInviteModal(false);
      setInviteIdentifier('');
      toast.success('Undangan anggota tim berhasil dikirim.');
      fetchMembers(currentProject.id);
    } catch (err: any) {
      setInviteError(err.message || 'Terjadi kesalahan saat mengundang.');
    } finally {
      setIsInviting(false);
    }
  };

  const handleUpdateMemberRole = async (memberId: string, newRole: 'editor' | 'viewer') => {
    if (!currentProject) return;
    try {
      setUpdatingMemberId(memberId);
      const res = await fetch(`/api/track/projects/${currentProject.id}/members/${memberId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ role: newRole }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah hak akses');
      toast.success(`Peran anggota diperbarui menjadi ${newRole.toUpperCase()}.`);
      fetchMembers(currentProject.id);
    } catch (err: any) {
      toast.error(err.message || 'Gagal mengubah peran anggota');
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRemoveMember = (member: ProjectMember) => {
    setMemberPendingRemoval(member);
  };

  const confirmRemoveMember = async () => {
    if (!currentProject || !memberPendingRemoval) return;

    try {
      setDeletingMemberId(memberPendingRemoval.id);
      const res = await fetch(
        `/api/track/projects/${currentProject.id}/members/${memberPendingRemoval.id}`,
        {
          method: 'DELETE',
          credentials: 'include',
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus anggota');
      toast.success(`Hak akses ${memberPendingRemoval.name || 'anggota'} berhasil dicabut.`);
      setMemberPendingRemoval(null);
      fetchMembers(currentProject.id);
    } catch (err: any) {
      toast.error(err.message || 'Gagal menghapus anggota');
    } finally {
      setDeletingMemberId(null);
    }
  };

  const roleCounts = useMemo(() => {
    let owner = 0;
    let editor = 0;
    let viewer = 0;
    for (const m of members) {
      if (m.role === 'owner' || m.isOwner) owner += 1;
      else if (m.role === 'editor') editor += 1;
      else viewer += 1;
    }
    return { total: members.length, owner, editor, viewer };
  }, [members]);

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      const normalizedRole = m.role === 'owner' || m.isOwner ? 'owner' : m.role;
      if (roleFilter !== 'all' && normalizedRole !== roleFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.username || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q)
      );
    });
  }, [members, roleFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Anggota Tim & Hak Akses (RBAC)"
        description="Kelola kolaborasi multi-user, undangan anggota, dan kontrol izin peran (Owner, Editor, Viewer) untuk setiap workspace."
        badge={
          currentProject && (
            <Badge
              variant={
                currentProject.role === 'owner' || !currentProject.role
                  ? 'success'
                  : currentProject.role === 'editor'
                  ? 'info'
                  : 'neutral'
              }
              size="sm"
            >
              Peran Anda: {(currentProject.role || 'owner').toUpperCase()}
            </Badge>
          )
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {projects.length > 0 && currentProject && (
              <div className="h-9 flex items-center gap-2 bg-white border border-zinc-200 rounded-xl px-3 shadow-card">
                <Building2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <select
                  value={currentProject.id}
                  onChange={(e) => selectProject(e.target.value)}
                  aria-label="Pilih Workspace"
                  className="bg-transparent text-xs font-semibold text-zinc-800 focus:outline-none cursor-pointer pr-1"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button
              variant="outline"
              size="md"
              onClick={() => currentProject?.id && fetchMembers(currentProject.id)}
              disabled={loadingMembers || !currentProject}
              leftIcon={<RotateCw className={`w-3.5 h-3.5 ${loadingMembers ? 'animate-spin' : ''}`} />}
            >
              Segarkan
            </Button>

            {currentProject && isCurrentUserOwner && (
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setInviteIdentifier('');
                  setInviteRole('editor');
                  setInviteError(null);
                  setShowInviteModal(true);
                }}
                leftIcon={<UserPlus className="w-3.5 h-3.5" />}
              >
                Undang Anggota
              </Button>
            )}
          </div>
        }
      />

      {/* Ringkasan Peran RBAC */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-emerald-600" />
              Owner (Pemilik)
            </span>
            <Badge variant="success" size="sm" className="tabular-nums">
              {roleCounts.owner}
            </Badge>
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Kontrol penuh atas pengaturan workspace, API keys, penghapusan proyek, dan manajemen hak akses anggota tim.
          </p>
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5">
              <Pencil className="w-4 h-4 text-indigo-600" />
              Editor (Operasional)
            </span>
            <Badge variant="info" size="sm" className="tabular-nums">
              {roleCounts.editor}
            </Badge>
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Mengelola integrasi akun media sosial, sinkronisasi konten, Link-in-Bio, dan tindak lanjut prospek CRM Leads.
          </p>
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-zinc-600" />
              Viewer (Lihat Saja)
            </span>
            <Badge variant="neutral" size="sm" className="tabular-nums">
              {roleCounts.viewer}
            </Badge>
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Akses baca untuk memantau laporan metrik web, performa media sosial, dan ringkasan prospek tanpa izin ubah data.
          </p>
        </Card>
      </div>

      {/* Konten Utama: Daftar Anggota Tim */}
      {projectLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : !currentProject ? (
        <Card padding="lg">
          <EmptyState
            icon={<Layers className="w-5 h-5" />}
            title="Belum ada workspace aktif"
            description="Buat atau pilih workspace terlebih dahulu di menu Manajemen & Integrasi untuk mengelola anggota tim."
            action={
              <Link
                href="/dashboard/projects"
                className="h-9 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-card"
              >
                Buka Manajemen Workspace
              </Link>
            }
          />
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          {/* Toolbar Filter & Search */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-zinc-50/80 border-b border-zinc-200">
            <SegmentedControl
              ariaLabel="Filter peran anggota tim"
              value={roleFilter}
              onChange={(val) => setRoleFilter(val as typeof roleFilter)}
              items={[
                { id: 'all', label: 'Semua', count: roleCounts.total },
                { id: 'owner', label: 'Owner', count: roleCounts.owner },
                { id: 'editor', label: 'Editor', count: roleCounts.editor },
                { id: 'viewer', label: 'Viewer', count: roleCounts.viewer },
              ]}
            />

            <SearchInput
              wrapperClassName="w-full sm:w-64"
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Cari nama, @username, atau email..."
              aria-label="Cari anggota tim"
              clearLabel="Bersihkan pencarian anggota"
            />
          </div>

          {loadingMembers ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Memuat daftar anggota tim untuk workspace <strong>{currentProject.name}</strong>...
            </div>
          ) : members.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title="Belum ada anggota tim terdaftar"
                description="Undang staf atau klien Anda dengan memasukkan email atau username akun Firenalytics mereka."
                action={
                  isCurrentUserOwner ? (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<UserPlus className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setInviteIdentifier('');
                        setInviteRole('editor');
                        setInviteError(null);
                        setShowInviteModal(true);
                      }}
                    >
                      Undang Anggota Pertama
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title="Tidak ada anggota yang cocok"
                description="Coba ubah filter peran atau kata kunci pencarian Anda."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRoleFilter('all');
                      setSearchQuery('');
                    }}
                  >
                    Reset Filter
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-700">
                <thead className="text-[11px] uppercase tracking-wider bg-zinc-50 text-zinc-500 border-b border-zinc-200">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Nama / Pengguna</th>
                    <th className="px-5 py-3 font-semibold">Email</th>
                    <th className="px-5 py-3 font-semibold">Peran (Role)</th>
                    <th className="px-5 py-3 font-semibold">Bergabung Pada</th>
                    <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 bg-white text-xs">
                  {filteredMembers.map((m) => {
                    const isMemberOwner = m.role === 'owner' || m.isOwner;
                    const canManage = isCurrentUserOwner && !isMemberOwner;

                    return (
                      <tr key={m.id || m.userId} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="px-5 py-3.5 font-medium text-zinc-900">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-zinc-900 text-white font-semibold flex items-center justify-center text-[11px] shrink-0">
                              {(m.name || m.username || 'U').charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-semibold leading-tight">{m.name || m.username}</div>
                              <div className="text-[10px] text-zinc-500 font-mono">@{m.username}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-zinc-600 font-mono text-[11px]">
                          {m.email}
                        </td>
                        <td className="px-5 py-3.5">
                          {isMemberOwner ? (
                            <Badge variant="success" size="sm">
                              <ShieldCheck className="w-3 h-3" />
                              OWNER
                            </Badge>
                          ) : canManage ? (
                            <select
                              value={m.role}
                              disabled={updatingMemberId === m.id}
                              aria-label={`Ubah peran ${m.name || m.username}`}
                              onChange={(e) =>
                                handleUpdateMemberRole(m.id, e.target.value as 'editor' | 'viewer')
                              }
                              className="h-9 px-3 rounded-xl text-xs font-semibold border border-zinc-200 bg-white text-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 cursor-pointer shadow-card disabled:opacity-50"
                            >
                              <option value="editor">EDITOR (Akses Operasional)</option>
                              <option value="viewer">VIEWER (Hanya Lihat)</option>
                            </select>
                          ) : (
                            <Badge
                              variant={m.role === 'editor' ? 'info' : 'neutral'}
                              size="sm"
                            >
                              {m.role.toUpperCase()}
                            </Badge>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-zinc-500 text-[11px] tabular-nums">
                          {m.createdAt ? new Date(m.createdAt).toLocaleDateString('id-ID') : '-'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {canManage ? (
                            <button
                              type="button"
                              disabled={deletingMemberId === m.id}
                              onClick={() => handleRemoveMember(m)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                              title="Cabut akses anggota ini"
                              aria-label={`Cabut akses ${m.name || m.username}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : isMemberOwner ? (
                            <span className="text-[11px] text-zinc-500 font-medium italic">
                              Pemilik Proyek
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400 italic">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Modal Dialog: Konfirmasi Cabut Hak Akses Anggota Tim */}
      <ConfirmDialog
        isOpen={Boolean(memberPendingRemoval)}
        onClose={() => setMemberPendingRemoval(null)}
        onConfirm={confirmRemoveMember}
        variant="danger"
        isLoading={Boolean(deletingMemberId)}
        title="Cabut Hak Akses Anggota?"
        description={
          <>
            Pengguna <strong>{memberPendingRemoval?.name || 'ini'}</strong> akan langsung kehilangan akses ke workspace{' '}
            <strong>{currentProject?.name}</strong>.
          </>
        }
        confirmLabel="Ya, Cabut Akses"
      />

      {/* Modal: Undang Anggota Tim ke Workspace (RBAC) */}
      <Modal
        isOpen={Boolean(showInviteModal && currentProject)}
        onClose={() => {
          if (!isInviting) setShowInviteModal(false);
        }}
        closeOnBackdrop={!isInviting}
        closeOnEsc={!isInviting}
        hideCloseButton={isInviting}
        size="md"
        title={
          <span className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </span>
            <span>Undang Anggota Tim</span>
          </span>
        }
        description={currentProject ? `Workspace: ${currentProject.name}` : undefined}
        footer={
          <>
            <Button
              variant="outline"
              disabled={isInviting}
              onClick={() => setShowInviteModal(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              form="invite-member-form"
              isLoading={isInviting}
              loadingText="Mengirim..."
              leftIcon={<UserPlus className="w-3.5 h-3.5" />}
            >
              Kirim Undangan
            </Button>
          </>
        }
      >
        <form id="invite-member-form" onSubmit={handleInviteMember} className="space-y-4 text-xs">
          {inviteError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
              <span>{inviteError}</span>
            </div>
          )}

          <Input
            label="Email atau Username Pengguna"
            type="text"
            required
            value={inviteIdentifier}
            onChange={(e) => setInviteIdentifier(e.target.value)}
            placeholder="Contoh: tim@agensi.com atau alex_dev"
            hint="Pastikan pengguna tersebut telah memiliki akun di Firenalytics."
            className="text-xs h-9"
            autoFocus
          />

          <Select
            label="Peran & Hak Akses"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as 'editor' | 'viewer')}
            options={[
              {
                value: 'editor',
                label: 'Editor — Akses Operasional Penuh (Hubungkan Akun, Link-in-Bio, Sinkronisasi)',
              },
              {
                value: 'viewer',
                label: 'Viewer — Akses Lihat Saja (Melihat Grafik & Unduh Laporan)',
              },
            ]}
            className="text-xs h-9"
          />

          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-zinc-600 text-[11px] leading-relaxed">
            Anggota yang diundang akan langsung dapat memilih workspace{' '}
            <strong>{currentProject?.name}</strong> di menu samping (Sidebar) setelah undangan terkirim.
          </div>
        </form>
      </Modal>
    </div>
  );
}
