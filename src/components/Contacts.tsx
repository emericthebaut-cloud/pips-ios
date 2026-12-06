import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, UserPlus, Trash2, Mail, Loader2, Check, AlertCircle,
  Users, FolderPlus, ChevronRight, X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface ContactRow {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

interface GroupRow {
  id: string;
  title: string;
  created_at: string;
  member_count?: number;
}

interface ContactsProps {
  sessionUserId: string;
  onBack: () => void;
}

export function Contacts({ sessionUserId, onBack }: ContactsProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'contacts' | 'groups'>('contacts');
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Add contact form
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Create group form
  const [groupTitle, setGroupTitle] = useState('');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Group detail
  const [openGroup, setOpenGroup] = useState<GroupRow | null>(null);
  const [groupMembers, setGroupMembers] = useState<ContactRow[]>([]);
  const [groupMemberContactIds, setGroupMemberContactIds] = useState<Set<string>>(new Set());
  const [loadingGroup, setLoadingGroup] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);

  // Add new contact from within group detail
  const [groupEmail, setGroupEmail] = useState('');
  const [groupName, setGroupName] = useState('');
  const [addingGroupContact, setAddingGroupContact] = useState(false);
  const [groupFormError, setGroupFormError] = useState<string | null>(null);
  const [groupFormSuccess, setGroupFormSuccess] = useState<string | null>(null);

  const loadContacts = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('contacts')
      .select('id, email, name, created_at')
      .eq('owner_id', sessionUserId)
      .order('created_at', { ascending: false });
    if (error) {
      setError(t('contacts.errorLoadContacts'));
      setLoading(false);
      return;
    }
    setContacts((data as ContactRow[]) ?? []);
    setLoading(false);
  }, [sessionUserId, t]);

  const loadGroups = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('contact_groups')
      .select('id, title, created_at')
      .eq('owner_id', sessionUserId)
      .order('created_at', { ascending: false });
    if (error) return;
    const groupRows = (data as GroupRow[]) ?? [];
    // Load member counts
    if (groupRows.length > 0) {
      const groupIds = groupRows.map((g) => g.id);
      const { data: members } = await supabase
        .from('contact_group_members')
        .select('group_id')
        .in('group_id', groupIds);
      const counts = new Map<string, number>();
      (members as { group_id: string }[] | null)?.forEach((m) => {
        counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
      });
      groupRows.forEach((g) => { g.member_count = counts.get(g.id) ?? 0; });
    }
    setGroups(groupRows);
  }, [sessionUserId]);

  useEffect(() => {
    loadContacts();
    loadGroups();
  }, [loadContacts, loadGroups]);

  const handleAdd = async () => {
    if (!supabase) return;
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setError(t('contacts.errorInvalidEmail'));
      return;
    }
    setAdding(true);
    setError(null);
    setSuccess(null);

    const { data: existing } = await supabase
      .from('contacts')
      .select('id')
      .eq('owner_id', sessionUserId)
      .eq('email', email)
      .maybeSingle();

    if (existing) {
      setError(t('contacts.errorAlreadyExists'));
      setAdding(false);
      return;
    }

    const { data: pipsUserId, error: lookupError } = await supabase
      .rpc('is_pips_user', { p_email: email });

    if (lookupError || !pipsUserId) {
      setError(t('contacts.errorNotPipsUser'));
      setAdding(false);
      return;
    }

    const { error: insertError } = await supabase.from('contacts').insert({
      owner_id: sessionUserId,
      email,
      name: nameInput.trim(),
    });

    if (insertError) {
      setError(t('contacts.errorAddContact'));
      setAdding(false);
      return;
    }

    setEmailInput('');
    setNameInput('');
    setAdding(false);
    setSuccess(t('contacts.successAdded'));
    setTimeout(() => setSuccess(null), 3000);
    loadContacts();
  };

  const handleDelete = async (contactId: string) => {
    if (!supabase) return;
    setDeletingId(contactId);
    await supabase.from('contacts').delete().eq('id', contactId);
    setDeletingId(null);
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
  };

  const handleCreateGroup = async () => {
    if (!supabase) return;
    const title = groupTitle.trim();
    if (!title) {
      setError(t('contacts.errorTitleRequired'));
      return;
    }
    setCreatingGroup(true);
    setError(null);

    const { error: insertError } = await supabase.from('contact_groups').insert({
      owner_id: sessionUserId,
      title,
    });

    if (insertError) {
      setError(t('contacts.errorCreateGroup'));
      setCreatingGroup(false);
      return;
    }

    setGroupTitle('');
    setCreatingGroup(false);
    setShowCreateGroup(false);
    setSuccess(t('contacts.successGroupCreated'));
    setTimeout(() => setSuccess(null), 3000);
    loadGroups();
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!supabase) return;
    await supabase.from('contact_groups').delete().eq('id', groupId);
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    if (openGroup?.id === groupId) setOpenGroup(null);
  };

  const loadGroupDetails = useCallback(async (group: GroupRow) => {
    if (!supabase) return;
    setLoadingGroup(true);
    setOpenGroup(group);
    const { data: memberRows } = await supabase
      .from('contact_group_members')
      .select('contact_id')
      .eq('group_id', group.id);
    const memberIds = new Set((memberRows as { contact_id: string }[] | null)?.map((m) => m.contact_id) ?? []);
    setGroupMemberContactIds(memberIds);

    if (memberIds.size > 0) {
      const { data: memberContacts } = await supabase
        .from('contacts')
        .select('id, email, name, created_at')
        .in('id', Array.from(memberIds));
      setGroupMembers((memberContacts as ContactRow[]) ?? []);
    } else {
      setGroupMembers([]);
    }
    setLoadingGroup(false);
  }, []);

  const handleToggleMember = async (contactId: string) => {
    if (!supabase || !openGroup) return;
    setAddingMembers(true);

    if (groupMemberContactIds.has(contactId)) {
      await supabase
        .from('contact_group_members')
        .delete()
        .eq('group_id', openGroup.id)
        .eq('contact_id', contactId);
      setGroupMemberContactIds((prev) => {
        const next = new Set(prev);
        next.delete(contactId);
        return next;
      });
      setGroupMembers((prev) => prev.filter((c) => c.id !== contactId));
    } else {
      const { error } = await supabase.from('contact_group_members').insert({
        group_id: openGroup.id,
        contact_id: contactId,
      });
      if (!error) {
        setGroupMemberContactIds((prev) => new Set(prev).add(contactId));
        const contact = contacts.find((c) => c.id === contactId);
        if (contact) setGroupMembers((prev) => [...prev, contact]);
      }
    }
    setAddingMembers(false);
    loadGroups();
  };

  const handleAddContactInGroup = async () => {
    if (!supabase || !openGroup) return;
    const email = groupEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setGroupFormError(t('contacts.errorInvalidEmail'));
      return;
    }
    setAddingGroupContact(true);
    setGroupFormError(null);
    setGroupFormSuccess(null);

    const { data: existing } = await supabase
      .from('contacts')
      .select('id')
      .eq('owner_id', sessionUserId)
      .eq('email', email)
      .maybeSingle();

    let contactId: string | null = null;

    if (existing) {
      contactId = (existing as { id: string }).id;
      if (groupMemberContactIds.has(contactId)) {
        setGroupFormError(t('contacts.errorAlreadyInGroup'));
        setAddingGroupContact(false);
        return;
      }
    } else {
      const { data: pipsUserId, error: lookupError } = await supabase
        .rpc('is_pips_user', { p_email: email });

      if (lookupError || !pipsUserId) {
        setGroupFormError(t('contacts.errorNotPipsUser'));
        setAddingGroupContact(false);
        return;
      }

      const { data: inserted, error: insertError } = await supabase.from('contacts').insert({
        owner_id: sessionUserId,
        email,
        name: groupName.trim(),
      }).select('id').single();

      if (insertError || !inserted) {
        setGroupFormError(t('contacts.errorAddContact'));
        setAddingGroupContact(false);
        return;
      }
      contactId = (inserted as { id: string }).id;
    }

    const { error: memberError } = await supabase.from('contact_group_members').insert({
      group_id: openGroup.id,
      contact_id: contactId,
    });

    if (memberError) {
      setGroupFormError(t('contacts.errorAddToGroup'));
      setAddingGroupContact(false);
      return;
    }

    const newContact: ContactRow = { id: contactId, email, name: groupName.trim(), created_at: new Date().toISOString() };
    setGroupMemberContactIds((prev) => new Set(prev).add(contactId!));
    setGroupMembers((prev) => [...prev, newContact]);
    setContacts((prev) => prev.some((c) => c.id === contactId) ? prev : [newContact, ...prev]);
    setGroupEmail('');
    setGroupName('');
    setAddingGroupContact(false);
    setGroupFormSuccess(t('contacts.successAddedToGroup'));
    setTimeout(() => setGroupFormSuccess(null), 3000);
    loadGroups();
  };

  // ---- Group detail view ----
  if (openGroup) {
    const availableContacts = contacts.filter((c) => !groupMemberContactIds.has(c.id));

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[#dbeaf4]">
        <div className="px-5 pt-12 pb-4 shrink-0 flex items-center gap-3">
          <button
            onClick={() => setOpenGroup(null)}
            className="w-10 h-10 rounded-xl bg-white flex items-center justify-center active:scale-90 transition-transform card-shadow"
          >
            <ArrowLeft size={20} className="text-[#2c4a63]" />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center card-shadow shrink-0">
              <Users className="text-white" size={20} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-900 leading-tight text-[#2c4a63] truncate">{openGroup.title}</h1>
              <p className="text-xs text-[#5a8fae]">
                {t('contacts.members', { count: groupMembers.length })}
              </p>
            </div>
          </div>
          <button
            onClick={() => handleDeleteGroup(openGroup.id)}
            className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center active:scale-90 transition-transform shrink-0"
          >
            <Trash2 size={18} className="text-red-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-8">
          {loadingGroup ? (
            <div className="flex flex-col items-center justify-center py-16">
              <Loader2 className="text-brand-500 animate-spin" size={28} />
            </div>
          ) : (
            <>
              {/* Add members section */}
              {showAddMembers ? (
                <div className="bg-white rounded-3xl border border-surface-200 p-4 space-y-3 mb-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-900 text-[#2c4a63]">{t('contacts.addMembers')}</h2>
                    <button onClick={() => setShowAddMembers(false)} className="w-8 h-8 rounded-lg bg-surface-100 flex items-center justify-center">
                      <X size={16} className="text-surface-500" />
                    </button>
                  </div>

                  {/* Create new contact directly in group */}
                  <div className="bg-[#f0f4f8] rounded-2xl p-3 space-y-2">
                    <p className="text-xs font-bold text-[#2c4a63] uppercase tracking-wide">{t('contacts.newContact')}</p>
                    <div className="relative">
                      <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400 pointer-events-none" />
                      <input
                        type="email"
                        value={groupEmail}
                        onChange={(e) => { setGroupEmail(e.target.value); setGroupFormError(null); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && groupEmail.includes('@') && !addingGroupContact) handleAddContactInGroup(); }}
                        placeholder="email@exemple.com"
                        className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-surface-200 bg-white text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors placeholder:text-surface-400"
                      />
                    </div>
                    <input
                      type="text"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && groupEmail.includes('@') && !addingGroupContact) handleAddContactInGroup(); }}
                      placeholder={t('contacts.nameOptional')}
                      className="w-full px-4 py-2.5 rounded-xl border border-surface-200 bg-white text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors placeholder:text-surface-400"
                    />
                    {groupFormError && (
                      <div className="flex items-center gap-2">
                        <AlertCircle size={13} className="text-accent-coral shrink-0" />
                        <p className="text-xs text-accent-coral font-medium">{groupFormError}</p>
                      </div>
                    )}
                    {groupFormSuccess && (
                      <div className="flex items-center gap-2 animate-slide-up">
                        <Check size={13} className="text-accent-green shrink-0" />
                        <p className="text-xs text-accent-green font-medium">{groupFormSuccess}</p>
                      </div>
                    )}
                    <button
                      onClick={handleAddContactInGroup}
                      disabled={!groupEmail.includes('@') || addingGroupContact}
                      className="w-full py-2.5 rounded-xl bg-brand-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-40"
                    >
                      {addingGroupContact ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                      {t('contacts.createAndAdd')}
                    </button>
                  </div>

                  {/* Existing contacts to add */}
                  <div>
                    <div className="border-t border-surface-200 pt-3 mb-2">
                      <p className="text-xs font-bold text-[#2c4a63] uppercase tracking-wide">
                        {t('contacts.existingContacts', { count: availableContacts.length })}
                      </p>
                    </div>
                    {availableContacts.length === 0 ? (
                      <p className="text-sm text-[#5a8fae] text-center py-4">
                        {t('contacts.allContactsInGroup')}
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto no-scrollbar">
                        {availableContacts.map((contact) => (
                        <button
                          key={contact.id}
                          onClick={() => handleToggleMember(contact.id)}
                          disabled={addingMembers}
                          className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#f0f4f8] border border-surface-200 active:scale-95 transition-transform disabled:opacity-50 text-left"
                        >
                          <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
                            <Mail size={16} className="text-brand-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            {contact.name ? (
                              <>
                                <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.name}</p>
                                <p className="text-xs text-surface-400 truncate">{contact.email}</p>
                              </>
                            ) : (
                              <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.email}</p>
                            )}
                          </div>
                          <UserPlus size={16} className="text-brand-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                </div>
              ) : (
                <button
                  onClick={() => { setShowAddMembers(true); setGroupFormError(null); setGroupFormSuccess(null); }}
                  className="w-full py-3 mb-4 rounded-xl bg-brand-500 text-white font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform card-shadow"
                >
                  <UserPlus size={18} />
                  {t('contacts.addMembers')}
                </button>
              )}

              {/* Members */}
              {groupMembers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="w-14 h-14 rounded-full bg-surface-100 flex items-center justify-center mb-3">
                    <Users className="text-surface-400" size={24} />
                  </div>
                  <p className="font-semibold text-[#2c4a63]">{t('contacts.noMembers')}</p>
                  <p className="text-sm text-[#5a8fae] mt-1">{t('contacts.noMembersDesc')}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {groupMembers.map((contact) => (
                    <div key={contact.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-surface-200 card-shadow">
                      <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
                        <Mail size={18} className="text-brand-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        {contact.name ? (
                          <>
                            <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.name}</p>
                            <p className="text-xs text-surface-400 truncate">{contact.email}</p>
                          </>
                        ) : (
                          <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.email}</p>
                        )}
                      </div>
                      <button
                        onClick={() => handleToggleMember(contact.id)}
                        disabled={addingMembers}
                        className="w-8 h-8 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center active:scale-90 transition-transform shrink-0 disabled:opacity-50"
                      >
                        <X size={14} className="text-red-400" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ---- Main contacts/groups view ----
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#dbeaf4]">
      {/* Header */}
      <div className="px-5 pt-12 pb-2 shrink-0 flex items-center gap-3">
        <button
          onClick={onBack}
          className="w-10 h-10 rounded-xl bg-white flex items-center justify-center active:scale-90 transition-transform card-shadow"
        >
          <ArrowLeft size={20} className="text-[#2c4a63]" />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center card-shadow">
            <Mail className="text-white" size={20} strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-900 leading-tight text-[#2c4a63]">{t('contacts.title')}</h1>
            <p className="text-xs text-[#5a8fae]">{t('contacts.subtitle')}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-5 pb-3 shrink-0">
        <div className="flex gap-2 bg-white rounded-2xl p-1 border border-surface-200">
          <button
            onClick={() => setTab('contacts')}
            className={`flex-1 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
              tab === 'contacts' ? 'bg-brand-500 text-white' : 'text-[#5a8fae]'
            }`}
          >
            <Mail size={16} />
            {t('contacts.contactsTab')}
          </button>
          <button
            onClick={() => setTab('groups')}
            className={`flex-1 py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
              tab === 'groups' ? 'bg-brand-500 text-white' : 'text-[#5a8fae]'
            }`}
          >
            <Users size={16} />
            {t('contacts.groupsTab')}
          </button>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 pb-8">
        {tab === 'contacts' && (
          <>
            {/* Add contact form */}
            <div className="bg-white rounded-3xl border border-surface-200 p-4 space-y-3 mb-4">
              <div className="flex items-center gap-2 mb-1">
                <UserPlus className="text-brand-600" size={18} strokeWidth={2.5} />
                <h2 className="font-display text-base font-900 text-[#2c4a63]">{t('contacts.addContact')}</h2>
              </div>

              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400 pointer-events-none" />
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => { setEmailInput(e.target.value); setError(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && emailInput.includes('@') && !adding) handleAdd(); }}
                  placeholder="email@exemple.com"
                  className="w-full pl-11 pr-4 py-3 rounded-xl border border-surface-200 bg-[#f0f4f8] text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors placeholder:text-surface-400"
                />
              </div>

              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && emailInput.includes('@') && !adding) handleAdd(); }}
                placeholder={t('contacts.nameOptional')}
                className="w-full px-4 py-3 rounded-xl border border-surface-200 bg-[#f0f4f8] text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors placeholder:text-surface-400"
              />

              {error && tab === 'contacts' && (
                <div className="flex items-center gap-2 px-1">
                  <AlertCircle size={14} className="text-accent-coral shrink-0" />
                  <p className="text-xs text-accent-coral font-medium">{error}</p>
                </div>
              )}

              {success && tab === 'contacts' && (
                <div className="flex items-center gap-2 px-1 animate-slide-up">
                  <Check size={14} className="text-accent-green shrink-0" />
                  <p className="text-xs text-accent-green font-medium">{success}</p>
                </div>
              )}

              <button
                onClick={handleAdd}
                disabled={!emailInput.includes('@') || adding}
                className="w-full py-3 rounded-xl bg-brand-500 text-white font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-40 card-shadow"
              >
                {adding ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
                {t('contacts.addGroup')}
              </button>
            </div>

            {/* Contact list */}
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16">
                <Loader2 className="text-brand-500 animate-spin" size={28} />
                <p className="text-sm text-[#5a8fae] mt-3">{t('common.loading')}</p>
              </div>
            ) : contacts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-full bg-surface-100 flex items-center justify-center mb-4">
                  <Mail className="text-surface-400" size={28} />
                </div>
                <p className="font-semibold text-[#2c4a63]">{t('contacts.noContacts')}</p>
                <p className="text-sm text-[#5a8fae] mt-1">
                  {t('contacts.noContactsDesc')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {contacts.map((contact) => (
                  <div key={contact.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-surface-200 card-shadow">
                    <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
                      <Mail size={18} className="text-brand-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      {contact.name ? (
                        <>
                          <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.name}</p>
                          <p className="text-xs text-surface-400 truncate">{contact.email}</p>
                        </>
                      ) : (
                        <p className="text-sm font-semibold text-[#2c4a63] truncate">{contact.email}</p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDelete(contact.id)}
                      disabled={deletingId === contact.id}
                      className="w-8 h-8 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center active:scale-90 transition-transform shrink-0 disabled:opacity-50"
                    >
                      {deletingId === contact.id ? <Loader2 size={14} className="text-red-400 animate-spin" /> : <Trash2 size={14} className="text-red-400" />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'groups' && (
          <>
            {/* Create group form */}
            {showCreateGroup ? (
              <div className="bg-white rounded-3xl border border-surface-200 p-4 space-y-3 mb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FolderPlus className="text-brand-600" size={18} strokeWidth={2.5} />
                    <h2 className="font-display text-base font-900 text-[#2c4a63]">{t('contacts.newGroup')}</h2>
                  </div>
                  <button onClick={() => setShowCreateGroup(false)} className="w-8 h-8 rounded-lg bg-surface-100 flex items-center justify-center">
                    <X size={16} className="text-surface-500" />
                  </button>
                </div>

                <input
                  type="text"
                  value={groupTitle}
                  onChange={(e) => { setGroupTitle(e.target.value); setError(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && groupTitle.trim() && !creatingGroup) handleCreateGroup(); }}
                  placeholder={t('contacts.groupTitlePlaceholder')}
                  className="w-full px-4 py-3 rounded-xl border border-surface-200 bg-[#f0f4f8] text-sm text-[#2c4a63] focus:border-brand-400 focus:outline-none transition-colors placeholder:text-surface-400"
                  autoFocus
                />

                {error && tab === 'groups' && (
                  <div className="flex items-center gap-2 px-1">
                    <AlertCircle size={14} className="text-accent-coral shrink-0" />
                    <p className="text-xs text-accent-coral font-medium">{error}</p>
                  </div>
                )}

                {success && tab === 'groups' && (
                  <div className="flex items-center gap-2 px-1 animate-slide-up">
                    <Check size={14} className="text-accent-green shrink-0" />
                    <p className="text-xs text-accent-green font-medium">{success}</p>
                  </div>
                )}

                <button
                  onClick={handleCreateGroup}
                  disabled={!groupTitle.trim() || creatingGroup}
                  className="w-full py-3 rounded-xl bg-brand-500 text-white font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-40 card-shadow"
                >
                  {creatingGroup ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                  {t('contacts.createGroup')}
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setShowCreateGroup(true); setError(null); setSuccess(null); }}
                className="w-full py-3 mb-4 rounded-xl bg-white border-2 border-dashed border-brand-300 text-brand-600 font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform card-shadow"
              >
                <FolderPlus size={18} />
                {t('contacts.createGroupBtn')}
              </button>
            )}

            {/* Group list */}
            {groups.length === 0 && !showCreateGroup ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-full bg-surface-100 flex items-center justify-center mb-4">
                  <Users className="text-surface-400" size={28} />
                </div>
                <p className="font-semibold text-[#2c4a63]">{t('contacts.noGroups')}</p>
                <p className="text-sm text-[#5a8fae] mt-1">
                  {t('contacts.noGroupsDesc')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {groups.map((group) => (
                  <button
                    key={group.id}
                    onClick={() => loadGroupDetails(group)}
                    className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white border border-surface-200 card-shadow active:scale-95 transition-transform text-left"
                  >
                    <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
                      <Users size={18} className="text-brand-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#2c4a63] truncate">{group.title}</p>
                      <p className="text-xs text-surface-400">
                        {t('contacts.members', { count: group.member_count ?? 0 })}
                      </p>
                    </div>
                    <ChevronRight size={18} className="text-surface-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
