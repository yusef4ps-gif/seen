'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { 
  UserPlus, Phone, ShieldCheck, CheckCircle2, Lock, Edit, Ban, PlayCircle, Trash2
} from 'lucide-react';
import { authEngine } from '@/lib/auth-engine';
import { User, Store, StaffPermission } from '@/lib/types';
import { getStoreBySlugAction } from '@/app/actions/store';
import {
  getStoreStaffAction,
  createStoreStaffAction,
  updateStoreStaffAction,
  toggleStoreStaffStatusAction,
  deleteStoreStaffAction,
} from '@/app/actions/staff';
import { logActivityAction } from '@/app/actions/activity';
import toast from 'react-hot-toast';

const AVAILABLE_PERMISSIONS: { id: StaffPermission, label: string }[] = [
  { id: 'manage_products', label: 'المنتجات والتصنيفات' },
  { id: 'manage_inventory', label: 'إدارة المخزون والتوريد' },
  { id: 'manage_orders', label: 'إدارة وتدقيق الطلبات' },
  { id: 'manage_customers', label: 'قاعدة بيانات العملاء' },
  { id: 'manage_marketing', label: 'السلات والعروض' },
  { id: 'delete_abandoned_carts', label: 'حذف السلات المتروكة' },
  { id: 'view_analytics', label: 'التقارير والمبيعات' },
  { id: 'manage_settings', label: 'إعدادات المتجر والمحافظ' },
  { id: 'manage_theme', label: 'تخصيص القوالب والهوية' }
];

export default function MerchantStaffPage() {
  const params = useParams();
  const slug = params.slug as string;

  const [store, setStore] = useState<Store | null>(null);
  const [staffMembers, setStaffMembers] = useState<User[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // Add Employee State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newEmployee, setNewEmployee] = useState({
    name: '',
    email: '',
    phone: '',
    staffTitle: 'مدير',
    password: '',
    salary: '',
    startDate: new Date().toISOString().split('T')[0],
    permissions: [] as StaffPermission[]
  });

  // Edit Employee State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<User | null>(null);

  const refreshStaff = async (storeId: string) => {
    const res = await getStoreStaffAction(storeId);
    if (res.success) {
      setStaffMembers(res.members as any);
      setAccessDenied(false);
    } else {
      setAccessDenied(true);
      setStaffMembers([]);
    }
    setIsLoadingStaff(false);
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmployee.name || !newEmployee.phone || !newEmployee.password || !store || isSaving) return;

    setIsSaving(true);
    const res = await createStoreStaffAction(store.id, {
      name: newEmployee.name,
      email: newEmployee.email,
      phone: newEmployee.phone,
      password: newEmployee.password,
      staffTitle: newEmployee.staffTitle,
      salary: newEmployee.salary ? Number(newEmployee.salary) : undefined,
      startDate: newEmployee.startDate || undefined,
      permissions: newEmployee.permissions,
    });
    setIsSaving(false);

    if (!res.success) {
      toast.error(res.error || 'تعذر إضافة الموظف');
      return;
    }

    logActivityAction({
      storeId: store.id,
      action: 'إضافة',
      details: `تمت إضافة الموظف الجديد: ${newEmployee.name}`,
      userName: authEngine.getCurrentUser()?.name || 'مالك المتجر',
      entity: 'موظف',
      device: window.navigator.userAgent
    });

    toast.success(`تمت إضافة الموظف "${newEmployee.name}" بنجاح ✓`);
    await refreshStaff(store.id);
    setIsAddModalOpen(false);
    setNewEmployee({
      name: '', email: '', phone: '', staffTitle: 'مدير', password: '', salary: '', 
      startDate: new Date().toISOString().split('T')[0], permissions: []
    });
  };

  const handleEditEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee || !store || isSaving) return;

    setIsSaving(true);
    const res = await updateStoreStaffAction(store.id, editingEmployee.id, {
      name: editingEmployee.name,
      email: editingEmployee.email,
      phone: editingEmployee.phone,
      password: editingEmployee.password || undefined,
      staffTitle: editingEmployee.staffTitle,
      salary: editingEmployee.salary ?? null,
      startDate: editingEmployee.startDate || null,
      permissions: editingEmployee.permissions || [],
    });
    setIsSaving(false);

    if (!res.success) {
      toast.error(res.error || 'تعذر تحديث بيانات الموظف');
      return;
    }

    logActivityAction({
      storeId: store.id,
      action: 'تعديل',
      details: `تم تعديل بيانات الموظف: ${editingEmployee.name}`,
      userName: authEngine.getCurrentUser()?.name || 'مالك المتجر',
      entity: 'موظف',
      device: window.navigator.userAgent
    });

    toast.success(`تم تحديث صلاحيات وبيانات "${editingEmployee.name}" ✓`);
    await refreshStaff(store.id);
    setIsEditModalOpen(false);
    setEditingEmployee(null);
  };

  const handleToggleStatus = async (userId: string) => {
    if (!store) return;
    if (!confirm('هل أنت متأكد من تغيير حالة حساب هذا الموظف؟')) return;
    const res = await toggleStoreStaffStatusAction(store.id, userId);
    if (!res.success) {
      toast.error(res.error || 'تعذر تحديث الحالة');
      return;
    }
    const user = staffMembers.find(u => u.id === userId);
    logActivityAction({
      storeId: store.id,
      action: 'تعديل',
      details: `تم تغيير حالة حساب الموظف: ${user?.name || ''}`,
      userName: authEngine.getCurrentUser()?.name || 'مالك المتجر',
      entity: 'موظف',
      device: window.navigator.userAgent
    });
    toast.success('تم تحديث حالة الموظف ✓');
    await refreshStaff(store.id);
  };

  const handleDeleteEmployee = async (userId: string) => {
    if (!store) return;
    if (!confirm('هل أنت متأكد من حذف حساب الموظف نهائياً؟ هذا الإجراء لا يمكن التراجع عنه.')) return;
    const user = staffMembers.find(u => u.id === userId);
    const res = await deleteStoreStaffAction(store.id, userId);
    if (!res.success) {
      toast.error(res.error || 'تعذر حذف الموظف');
      return;
    }
    logActivityAction({
      storeId: store.id,
      action: 'حذف',
      details: `تم حذف حساب الموظف: ${user?.name || ''}`,
      userName: authEngine.getCurrentUser()?.name || 'مالك المتجر',
      entity: 'موظف',
      device: window.navigator.userAgent
    });
    toast.success('تم حذف الموظف بنجاح');
    await refreshStaff(store.id);
    setIsEditModalOpen(false);
    setEditingEmployee(null);
  };

  const togglePermission = (perm: StaffPermission, isEditing: boolean) => {
    if (isEditing && editingEmployee) {
      const current = editingEmployee.permissions || [];
      const updated = current.includes(perm) ? current.filter(p => p !== perm) : [...current, perm];
      setEditingEmployee({ ...editingEmployee, permissions: updated });
    } else {
      const current = newEmployee.permissions || [];
      const updated = current.includes(perm) ? current.filter(p => p !== perm) : [...current, perm];
      setNewEmployee({ ...newEmployee, permissions: updated });
    }
  };

  useEffect(() => {
    async function init() {
      if (slug) {
        const s = await getStoreBySlugAction(slug);
        if (s) {
          setStore(s as any);
          await refreshStaff(s.id);
        }
      }
    }
    init();
  }, [slug]);

  if (!store || isLoadingStaff) return null;

  if (accessDenied) {
    return (
      <div className="py-16 text-center space-y-3 bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slate-800">
        <Lock className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          إدارة فريق العمل والصلاحيات مخصصة لمالك المتجر فقط
        </h2>
        <p className="text-xs text-slate-500">
          لا يملك حساب الموظف صلاحية إضافة أو تعديل أعضاء الفريق.
        </p>
      </div>
    );
  }

  const getPermissionLabel = (perm: StaffPermission) => {
    const p = AVAILABLE_PERMISSIONS.find(x => x.id === perm);
    return p ? p.label : perm;
  };

  return (
    <div className="space-y-6 text-right font-sans pb-20">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>فريق العمل وتفويض الصلاحيات (Staff & RBAC)</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold">
              {staffMembers.length} أعضاء
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة موظفي متجر {store.name}، وتوزيع مهام المحاسبة والمخازن والتوصيل
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-teal-50 text-teal-700 hover:bg-teal-100 border border-teal-200 transition-colors flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة موظف جديد</span>
          </button>
        </div>
      </div>

      {/* Staff Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {staffMembers.map((member) => {
          const isOwner = member.role === 'STORE_OWNER';
          const isSuspended = member.status === 'suspended';

          return (
            <div
              key={member.id}
              className={`p-5 rounded-3xl bg-white dark:bg-slateDark-900 border ${isSuspended ? 'border-red-200 dark:border-red-900/50' : 'border-slate-200 dark:border-slate-800'} shadow-xs space-y-4 flex flex-col justify-between relative overflow-hidden`}
            >
              {isSuspended && (
                <div className="absolute top-0 right-0 left-0 bg-red-500/10 text-red-600 text-xs text-center py-1 font-bold backdrop-blur-sm z-10">
                  الحساب مُجمد (موقوف)
                </div>
              )}

              <div className={`space-y-3 ${isSuspended ? 'opacity-75 pt-4' : ''}`}>
                
                {/* Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.name}
                        className={`w-12 h-12 rounded-2xl object-cover border ${isSuspended ? 'border-red-200 grayscale' : 'border-slate-200'} bg-slate-100`}
                      />
                    ) : (
                      <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center font-black text-base ${isSuspended ? 'border-red-200 bg-red-50 text-red-500' : 'border-slate-200 dark:border-slate-700 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300'}`}>
                        {member.name?.charAt(0) || 'م'}
                      </div>
                    )}
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        {member.name}
                      </h3>
                      <div className="text-[11px] text-slate-400 font-mono">{member.email}</div>
                    </div>
                  </div>

                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                    isOwner
                      ? 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300 border border-teal-200'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border border-amber-200'
                  }`}>
                    {isOwner ? '👑 مالك المتجر' : `🛠️ ${member.staffTitle || 'موظف'}`}
                  </span>
                </div>

                {/* Contact info */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>الهاتف: <strong>{member.phone}</strong></span>
                  <span className={`text-[10px] font-bold ${isSuspended ? 'text-red-500' : 'text-emerald-600'}`}>
                    {isSuspended ? 'الحساب معلق ⚠️' : 'الحساب نشط ✓'}
                  </span>
                </div>

                {/* Actions */}
                {!isOwner && (
                  <div className="flex gap-1">
                    <button 
                      onClick={() => { setEditingEmployee({ ...member, password: '' }); setIsEditModalOpen(true); }}
                      className="flex-1 py-1.5 px-1 rounded-lg text-[10px] sm:text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center justify-center gap-1"
                    >
                      <Edit className="w-3 h-3" /> تعديل
                    </button>
                    <button 
                      onClick={() => handleToggleStatus(member.id)}
                      className={`flex-1 py-1.5 px-1 rounded-lg text-[10px] sm:text-[11px] font-bold transition-colors flex items-center justify-center gap-1 ${
                        isSuspended ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700' : 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                      }`}
                    >
                      {isSuspended ? <PlayCircle className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                      {isSuspended ? 'تفعيل' : 'تجميد'}
                    </button>
                    <button 
                      onClick={() => handleDeleteEmployee(member.id)}
                      className="flex-1 py-1.5 px-1 rounded-lg text-[10px] sm:text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-600 transition-colors flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> حذف
                    </button>
                  </div>
                )}

                {/* Permissions Badges */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-slate-500">الأذونات الممنوحة:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {isOwner ? (
                      <span className="px-2 py-0.5 rounded-lg bg-teal-100 text-teal-800 text-[10px] font-bold">
                        صلاحيات كاملة مطلقة (Full Access)
                      </span>
                    ) : member.permissions && member.permissions.length > 0 ? (
                      member.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-medium border border-slate-200 dark:border-slate-700"
                        >
                          ✓ {getPermissionLabel(perm)}
                        </span>
                      ))
                    ) : (
                      <span className="text-[10px] text-slate-400">لا توجد صلاحيات مخصصة</span>
                    )}
                  </div>
                </div>

              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                {(member.salary || member.startDate) && (
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg">
                    {member.salary && <span>الراتب: {member.salary}</span>}
                    {member.startDate && <span>بدء العمل: {new Date(member.startDate).toLocaleDateString('ar-YE')}</span>}
                  </div>
                )}
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span>تاريخ التعيين: {new Date(member.createdAt).toLocaleDateString('ar-YE')}</span>
                  <span>آخر نشاط: {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleTimeString('ar-YE') : 'اليوم'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Employee Modal */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md overflow-y-auto pt-20">
          <div className="bg-white dark:bg-slateDark-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 dark:border-slate-800 my-auto">
            <div className="p-6">
              <h2 className="text-xl font-black text-slate-900 dark:text-white mb-6">
                {isEditModalOpen ? 'تعديل بيانات الموظف' : 'إضافة موظف جديد'}
              </h2>
              <form onSubmit={isEditModalOpen ? handleEditEmployee : handleAddEmployee} className="space-y-5">
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">اسم الموظف</label>
                    <input 
                      type="text" 
                      required 
                      value={isEditModalOpen ? editingEmployee?.name : newEmployee.name}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, name: e.target.value}) : setNewEmployee({...newEmployee, name: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" 
                      placeholder="مثال: أحمد محمد"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">رقم الهاتف (لتسجيل الدخول)</label>
                    <input 
                      type="tel" 
                      required 
                      value={isEditModalOpen ? editingEmployee?.phone : newEmployee.phone}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, phone: e.target.value}) : setNewEmployee({...newEmployee, phone: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500 text-left font-mono" 
                      placeholder="777000000"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">البريد الإلكتروني (لدخول الموظف)</label>
                    <input 
                      type="email" 
                      required 
                      value={isEditModalOpen ? editingEmployee?.email || '' : newEmployee.email}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, email: e.target.value}) : setNewEmployee({...newEmployee, email: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500 text-left font-mono" 
                      placeholder="staff@example.com"
                      dir="ltr"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      {isEditModalOpen ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'}
                    </label>
                    <input 
                      type="text" 
                      required={!isEditModalOpen}
                      value={isEditModalOpen ? editingEmployee?.password || '' : newEmployee.password}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, password: e.target.value}) : setNewEmployee({...newEmployee, password: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500 text-left font-mono" 
                      placeholder={isEditModalOpen ? 'اتركه فارغاً للإبقاء على الحالية' : 'مثال: 123456'}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">المسمى الوظيفي</label>
                  <input 
                    type="text" 
                    required 
                    value={isEditModalOpen ? editingEmployee?.staffTitle || '' : newEmployee.staffTitle}
                    onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, staffTitle: e.target.value}) : setNewEmployee({...newEmployee, staffTitle: e.target.value})}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500" 
                    placeholder="مثال: مسؤول مبيعات"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">الراتب (اختياري)</label>
                    <input 
                      type="number" 
                      value={isEditModalOpen ? editingEmployee?.salary || '' : newEmployee.salary}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, salary: Number(e.target.value)}) : setNewEmployee({...newEmployee, salary: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500 text-left font-mono" 
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">تاريخ بدء العمل</label>
                    <input 
                      type="date" 
                      value={isEditModalOpen ? editingEmployee?.startDate || '' : newEmployee.startDate}
                      onChange={(e) => isEditModalOpen ? setEditingEmployee({...editingEmployee!, startDate: e.target.value}) : setNewEmployee({...newEmployee, startDate: e.target.value})}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" 
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-sm font-bold text-slate-900 dark:text-white mb-3">الصلاحيات المخصصة للموظف</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-48 overflow-y-auto p-1">
                    {AVAILABLE_PERMISSIONS.map(perm => {
                      const isChecked = isEditModalOpen 
                        ? (editingEmployee?.permissions || []).includes(perm.id)
                        : newEmployee.permissions.includes(perm.id);
                        
                      return (
                        <label key={perm.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                          <input 
                            type="checkbox" 
                            checked={isChecked}
                            onChange={() => togglePermission(perm.id, isEditModalOpen)}
                            className="w-4 h-4 text-teal-600 rounded focus:ring-teal-500"
                          />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{perm.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3 flex-1">
                    <button 
                      type="submit" 
                      className="flex-1 px-4 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black transition-colors"
                    >
                      {isEditModalOpen ? 'حفظ التعديلات' : 'إضافة الموظف'}
                    </button>
                    <button 
                      type="button" 
                      onClick={() => {
                        setIsAddModalOpen(false);
                        setIsEditModalOpen(false);
                        setEditingEmployee(null);
                      }}
                      className="px-6 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors"
                    >
                      إلغاء
                    </button>
                  </div>
                  {isEditModalOpen && editingEmployee && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEmployee(editingEmployee.id)}
                      className="px-4 py-3 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 font-bold transition-colors flex items-center gap-2"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="hidden sm:inline">حذف الموظف</span>
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
