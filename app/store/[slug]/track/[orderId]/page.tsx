'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { 
  CheckCircle2, Clock, MessageSquare, ArrowLeft,
  Receipt, CreditCard, MapPin, Phone, Package, RotateCcw, X, Camera,
  Download, FileText, Sparkles
} from 'lucide-react';
import { Store, Order } from '@/lib/types';
import { formatCurrency } from '@/lib/currency-engine';
import { getOrderByIdAction, customerConfirmDeliveryAction, requestOrderReturnAction } from '@/app/actions/order';
import { getStoreBySlugAction } from '@/app/actions/store';
import { getCurrentCustomerAction } from '@/app/actions/customer-auth';

export default function OrderTrackingPage() {
  const params = useParams();
  const slug = params.slug as string;
  const orderId = params.orderId as string;

  const [store, setStore] = useState<Store | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [loading, setLoading] = useState(true);

  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnAttachments, setReturnAttachments] = useState<string[]>([]);
  const [selectedReturnItems, setSelectedReturnItems] = useState<any[]>([]);
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  
  const handleOpenReturnModal = () => {
    if (!order || !order.items) return;
    const items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
    setSelectedReturnItems(items.map((it: any) => ({ ...it, selected: false })));
    setReturnReason('');
    setReturnAttachments([]);
    setIsReturnModalOpen(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setReturnAttachments(prev => [...prev, ev.target!.result as string]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleToggleReturnItem = (idx: number) => {
    setSelectedReturnItems(prev => prev.map((it, i) => i === idx ? { ...it, selected: !it.selected } : it));
  };

  const handleSubmitReturn = async () => {
    const itemsToReturn = selectedReturnItems.filter(it => it.selected);
    if (itemsToReturn.length === 0) {
      alert('الرجاء اختيار منتج واحد على الأقل للاسترجاع');
      return;
    }
    
    setIsSubmittingReturn(true);
    const res = await requestOrderReturnAction({
      orderId: order!.id,
      reason: returnReason,
      attachments: returnAttachments,
      items: itemsToReturn.map(it => ({ item: it, quantity: it.quantity })) // store full item details for merchant dashboard
    });
    
    if (res.success) {
      alert('تم إرسال طلب الاسترجاع بنجاح');
      setIsReturnModalOpen(false);
      // Reload order to reflect new status
      const o = await getOrderByIdAction(orderId, store?.id);
      if (o) setOrder(o);
    } else {
      alert(res.error || 'حدث خطأ أثناء إرسال الطلب');
    }
    setIsSubmittingReturn(false);
  };


  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    async function loadOrder() {
      if (slug && orderId) {
        try {
          const s = await getStoreBySlugAction(slug);
          if (s) {
            setStore(s as any);
            const ord = await getOrderByIdAction(orderId, s.id);
            if (ord) {
              setOrder(ord as any);
              setAuthRequired(false);
            } else {
              const cust = await getCurrentCustomerAction().catch(() => null);
              setAuthRequired(!cust || cust.storeId !== s.id);
            }
          }
        } catch (error) {
          console.error("Error loading order tracking info:", error);
        } finally {
          setLoading(false);
        }
      }
    }

    loadOrder();

    intervalId = setInterval(() => {
      loadOrder();
    }, 5000);

    return () => clearInterval(intervalId);
  }, [slug, orderId]);

  const handleConfirmDelivery = async () => {
    if (!order) return;
    if (confirm('هل أنت متأكد من استلامك للطلب بالكامل؟')) {
      const res = await customerConfirmDeliveryAction(order.id);
      if (res.success) {
        setOrder(res.order as any);
      } else {
        alert(res.error || 'حدث خطأ أثناء التأكيد');
      }
    }
  };

  if (loading && !order) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center bg-slate-50 dark:bg-slateDark-950 text-slate-900 dark:text-white">
        <div className="space-y-4">
          <Clock className="w-12 h-12 text-slate-400 mx-auto animate-spin" />
          <h2 className="text-xl font-bold">جاري تحميل الفاتورة وبيانات الطلب...</h2>
        </div>
      </div>
    );
  }

  if (!store || !order) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slateDark-950 text-slate-900 dark:text-white">
        <Package className="w-16 h-16 text-slate-300 mb-4" />
        <h2 className="text-xl font-bold mb-2">
          {authRequired ? 'يرجى تسجيل الدخول لعرض تفاصيل الطلب' : 'عفواً، لم نتمكن من العثور على الطلب'}
        </h2>
        <p className="text-sm text-slate-500 mb-6 max-w-md">
          {authRequired
            ? 'لحماية خصوصيتك وبيانات طلبك، يجب تسجيل الدخول بحساب العميل المرتبط بهذا الطلب أولاً.'
            : 'قد يكون رقم الطلب غير صحيح أو أن الحساب الحالي لا يملك صلاحية الوصول إليه.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {authRequired && (
            <Link href={`/store/${slug}/account`} className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 transition-colors text-white rounded-xl font-bold text-sm">
              تسجيل الدخول لحسابي
            </Link>
          )}
          <Link href={`/store/${slug}`} className="px-6 py-3 bg-brand-600 hover:bg-brand-700 transition-colors text-white rounded-xl font-bold text-sm">
            العودة للمتجر
          </Link>
        </div>
      </div>
    );
  }

  // Define steps
  const steps = [
    { id: 'pending_payment', label: 'تم استلام الطلب', desc: 'تم تسجيل طلبك بنجاح في النظام' },
    { id: 'processing', label: 'قيد التجهيز والتغليف', desc: 'يقوم المتجر بتجهيز منتجاتك بعناية' },
    { id: 'shipped', label: 'جاري التوصيل والشحن', desc: 'تم تسليم الطلب لمندوب التوصيل' },
    { id: 'delivered', label: 'تم التسليم بنجاح', desc: 'تم استلام الطلب من قبل العميل' },
  ];

  const getStepStatus = (stepId: string) => {
    const statusOrder = ['pending_payment', 'new', 'processing', 'shipped', 'delivered'];
    const currentIdx = statusOrder.indexOf(order.status);
    const stepIdx = statusOrder.indexOf(stepId);
    if (order.status === 'delivered') return 'completed';
    if (currentIdx >= stepIdx) return 'completed';
    return 'upcoming';
  };

  const paymentMethodStr = order.paymentMethod === 'kuraimi' ? 'الكريمي' : order.paymentMethod === 'jawali' ? 'جوالي' : order.paymentMethod === 'cod' ? 'عند الاستلام' : !order.paymentMethod ? 'غير محدد' : order.paymentMethod;
  const isBankTransfer = !paymentMethodStr.includes('عند الاستلام') && !paymentMethodStr.includes('COD');

  // Parse items safely
  let itemsList: any[] = [];
  try {
    itemsList = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
  } catch(e) {}

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slateDark-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans pb-16">
      
      {/* Header */}
      <header className="bg-white dark:bg-slateDark-900 border-b border-slate-200 dark:border-slate-800 py-4 px-4 sm:px-8">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link href={`/store/${slug}`} className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-brand-600 transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span>العودة لمتجر {store.name}</span>
          </Link>

          <div className="flex items-center gap-2">
            {store.logo && <img src={store.logo} alt={store.name} className="w-8 h-8 rounded-xl object-cover bg-white border border-slate-100" />}
            <span className="font-bold text-xs">{store.name}</span>
          </div>
        </div>
      </header>

      {/* Main Track & Invoice Container */}
      <main className="max-w-5xl mx-auto px-4 py-8 w-full flex-1">
        
        {/* Top Success Banner */}
        <div className="p-6 mb-8 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            شكراً لك، تم الطلب بنجاح!
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
            لقد استلمنا طلبك وهو الآن قيد المتابعة. يمكنك حفظ هذه الصفحة أو الرجوع إليها لاحقاً عبر حسابك لمتابعة حالة الفاتورة.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Right Side: Tracker and Payment Instructions */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Payment Instructions (If Bank Transfer) */}
            {isBankTransfer && (order.status === 'pending_payment' || order.status === 'new') && (
              <div className="p-6 rounded-3xl bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 space-y-4 shadow-sm">
                <div className="flex items-center gap-3 text-brand-700 dark:text-brand-300 font-bold border-b border-brand-200/50 pb-3">
                  <CreditCard className="w-5 h-5" />
                  <h3>إرشادات الدفع: ({order.paymentMethod})</h3>
                </div>
                <div className="text-sm text-brand-800 dark:text-brand-200 space-y-2 leading-relaxed">
                  <p>الرجاء تحويل المبلغ الإجمالي المستحق، ثم إرسال صورة إيصال التحويل عبر الواتساب لتأكيد الطلب وتسريع عملية التجهيز.</p>
                </div>
                <div className="pt-2">
                  <a
                    href={`https://wa.me/${store.whatsapp || store.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`مرحباً متجر ${store.name}، قمت بتحويل مبلغ الطلب رقم ${order.orderNumber}، وهذا إيصال الدفع:`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center w-full sm:w-auto gap-2 px-6 py-3 rounded-2xl font-bold text-sm bg-brand-600 hover:bg-brand-500 text-white shadow-lg shadow-brand-600/20 transition-all"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>إرسال إيصال التحويل عبر WhatsApp</span>
                  </a>
                </div>
              </div>
            )}

            {/* Digital Deliverables Banner */}
            {itemsList.some((it: any) => it.digitalFileUrl) && (
              <div className="p-6 rounded-3xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 text-teal-800 dark:text-teal-200 font-bold text-sm">
                  <Sparkles className="w-5 h-5 text-teal-600" />
                  <span>الملفات والمستندات الرقمية المرفقة بطلبك 📥</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  تتضمن هذه الخدمة ملفات ومستندات رقمية جاهزة. يمكنك تحميلها والاحتفاظ بها مباشرة:
                </p>
                <div className="space-y-2">
                  {itemsList.filter((it: any) => it.digitalFileUrl).map((it: any, idx: number) => {
                    const isAllowed = it.digitalFileAccess !== 'verified' || order.paymentProofStatus === 'verified' || order.status === 'delivered' || order.status === 'processing';
                    return (
                      <div key={idx} className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-teal-200/60 dark:border-teal-800/60 flex items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-2 truncate">
                          <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                            {it.digitalFileName || it.productName}
                          </span>
                        </div>
                        {isAllowed ? (
                          <a
                            href={it.digitalFileUrl}
                            download={it.digitalFileName || 'ملف_الخدمة'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all active:scale-95 shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>تحميل الملف الآن 📥</span>
                          </a>
                        ) : (
                          <span className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 shrink-0 font-medium flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>بانتظار تأكيد التحويل</span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live Timeline Tracker */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slate-800 space-y-6 shadow-sm">
              <h3 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-3">
                حالة الطلب اللحظية
              </h3>

              <div className="space-y-6 relative before:absolute before:top-2 before:bottom-2 before:right-5 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                {steps.map((step, idx) => {
                  const status = getStepStatus(step.id);
                  const isCompleted = status === 'completed';

                  return (
                    <div key={step.id} className="relative flex items-start gap-5 pr-2">
                      
                      {/* Icon Node */}
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 z-10 transition-colors ${
                        isCompleted
                          ? 'bg-emerald-500 text-white ring-4 ring-emerald-100 dark:ring-emerald-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}>
                        {isCompleted ? <CheckCircle2 className="w-5 h-5" /> : idx + 1}
                      </div>

                      {/* Text */}
                      <div className="flex-1 pt-1">
                        <h4 className={`text-sm font-bold ${isCompleted ? 'text-slate-900 dark:text-white font-black' : 'text-slate-400'}`}>
                          {step.label}
                        </h4>
                        <p className="text-xs text-slate-500 mt-1">
                          {step.desc}
                        </p>
                      </div>

                    </div>
                  );
                })}
              </div>
            </div>

            {/* Customer Action: Confirm Delivery */}
            {order.status === 'shipped' && (
              <div className="p-6 rounded-3xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-center space-y-3 shadow-sm">
                <h3 className="font-bold text-amber-900 dark:text-amber-100">هل استلمت شحنتك؟</h3>
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  الرجاء تأكيد الاستلام بعد التأكد من سلامة المنتجات.
                </p>
                <button
                  onClick={handleConfirmDelivery}
                  className="px-8 py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-sm transition-all shadow-md"
                >
                  تأكيد استلام الطلب
                </button>
              </div>
            )}

            {/* Customer Action: Return Order */}
            {order.status === 'delivered' && (
              <div className="p-6 rounded-3xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 text-center space-y-3 shadow-sm mt-4">
                <h3 className="font-bold text-slate-900 dark:text-white">هل يوجد مشكلة في المنتجات؟</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  يمكنك تقديم طلب استرجاع للمنتجات خلال الفترة المسموحة.
                </p>
                <button
                  onClick={handleOpenReturnModal}
                  className="px-8 py-3 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 hover:border-brand-500 dark:hover:border-brand-500 text-slate-900 dark:text-white font-bold rounded-xl text-sm transition-all shadow-sm"
                >
                  تقديم طلب استرجاع
                </button>
              </div>
            )}
            
          </div>

          {/* Left Side: Invoice Design */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm relative">
              
              {/* Invoice Header */}
              <div className="p-6 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700/50 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 text-brand-600 dark:text-brand-400 font-bold mb-1">
                    <Receipt className="w-5 h-5" />
                    <h2 className="text-sm">تفاصيل الفاتورة</h2>
                  </div>
                  <div className="text-xl font-black text-slate-900 dark:text-white dir-ltr text-right">
                    {order.orderNumber}
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-[11px] text-slate-500 mb-1">تاريخ الطلب</div>
                  <div className="text-sm font-bold text-slate-700 dark:text-slate-300" dir="ltr">
                    {new Date(order.createdAt).toLocaleDateString('en-GB')}
                  </div>
                </div>
              </div>

              {/* Invoice Customer Info */}
              <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-700/50 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4 text-slate-500" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">المستلم</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{order.customerName}</div>
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-400 dir-ltr text-right">{order.customerPhone}</div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4 text-slate-500" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">عنوان التوصيل</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{order.city}</div>
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-400">{order.address}</div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <CreditCard className="w-4 h-4 text-slate-500" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">طريقة الدفع</div>
                    <div className="text-sm font-bold text-brand-600 dark:text-brand-400">{paymentMethodStr}</div>
                  </div>
                </div>
              </div>

              {/* Invoice Items */}
              <div className="p-6 border-b border-slate-200 dark:border-slate-700/50 bg-white dark:bg-slate-900">
                <h3 className="text-[11px] font-bold text-slate-400 mb-4 uppercase tracking-wider">المنتجات</h3>
                <div className="space-y-4">
                  {itemsList.map((it: any, idx: number) => (
                    <div key={idx} className="flex gap-3">
                      {it.productImage ? (
                        <img src={it.productImage} alt={it.productName} className="w-14 h-14 rounded-xl object-cover border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0" />
                      ) : (
                        <div className="w-14 h-14 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-400 font-black text-sm">
                          {it.productName?.charAt(0) || '•'}
                        </div>
                      )}
                      <div className="flex-1 flex flex-col justify-center">
                        <div className="flex justify-between items-start">
                          <div className="font-bold text-sm text-slate-900 dark:text-white line-clamp-2 leading-tight pl-2">
                            {it.productName}
                          </div>
                          <div className="font-bold text-sm text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                            {formatCurrency(it.total, order.currency)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          {it.variantName && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">{it.variantName}</span>}
                          <span className="text-[11px] font-medium text-slate-500">الكمية: {it.quantity}</span>
                          {it.digitalFileUrl && (
                            (it.digitalFileAccess !== 'verified' || order.paymentProofStatus === 'verified' || order.status === 'delivered' || order.status === 'processing' || Number(order.total) === 0) ? (
                              <a
                                href={it.digitalFileUrl}
                                download={it.digitalFileName || 'ملف_الخدمة'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold shadow-xs transition-all active:scale-95"
                              >
                                <Download className="w-3 h-3" />
                                <span>تحميل ({it.digitalFileName || 'الملف'}) 📥</span>
                              </a>
                            ) : (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/40">
                                ⏳ بانتظار تأكيد التحويل
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Invoice Totals */}
              <div className="p-6 bg-slate-50 dark:bg-slate-800/30 space-y-2.5">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">المجموع الفرعي:</span>
                  <span className="font-bold text-slate-700 dark:text-slate-300">{formatCurrency(order.subtotal, order.currency)}</span>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-sm text-brand-600 dark:text-brand-400">
                    <span>الخصم:</span>
                    <span className="font-bold">- {formatCurrency(order.discount, order.currency)}</span>
                  </div>
                )}
                {order.shippingCost > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">رسوم التوصيل:</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">{formatCurrency(order.shippingCost, order.currency)}</span>
                  </div>
                )}
                
                {/* Dashed Separator */}
                <div className="my-5 border-t-2 border-dashed border-slate-200 dark:border-slate-700 relative">
                  <div className="absolute -left-8 -top-3 w-6 h-6 rounded-full bg-slate-50 dark:bg-slateDark-950"></div>
                  <div className="absolute -right-8 -top-3 w-6 h-6 rounded-full bg-slate-50 dark:bg-slateDark-950"></div>
                </div>

                <div className="flex justify-between items-center text-lg font-black text-emerald-600 dark:text-emerald-400 pt-1">
                  <span>الإجمالي المستحق:</span>
                  <span>{formatCurrency(order.total, order.currency)}</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      </main>

    
      {/* نافذة طلب الاسترجاع */}
      {isReturnModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-md rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-900/50">
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-brand-600" />
                طلب استرجاع
              </h3>
              <button 
                onClick={() => setIsReturnModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-3">اختر المنتجات المراد إرجاعها:</p>
                <div className="space-y-3">
                  {selectedReturnItems.map((it, idx) => (
                    <div 
                      key={idx} 
                      onClick={() => handleToggleReturnItem(idx)}
                      className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700/50 cursor-pointer transition-colors"
                    >
                      <div className="pt-1 pointer-events-none">
                        <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${it.selected ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300 dark:border-slate-700'}`}>
                          {it.selected && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                      <div className="flex-1 pointer-events-none">
                        <div className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">{it.productName || it.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">الكمية: {it.quantity}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-900 dark:text-white mb-2">سبب الاسترجاع (اختياري)</label>
                <textarea
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="اكتب سبب رغبتك في إرجاع المنتجات..."
                  className="w-full h-24 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 text-sm outline-none focus:border-brand-500 dark:focus:border-brand-500 transition-all resize-none"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-900 dark:text-white mb-2">إرفاق صور (اختياري)</label>
                <div className="flex flex-wrap gap-3">
                  {returnAttachments.map((att, idx) => (
                    <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                      <img src={att} alt="Attachment" className="w-full h-full object-cover" />
                      <button
                        onClick={() => setReturnAttachments(prev => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 w-5 h-5 bg-black/50 text-white rounded-full flex items-center justify-center hover:bg-black/70"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <label className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-500 hover:text-brand-600 hover:border-brand-600 cursor-pointer transition-colors bg-slate-50 dark:bg-slate-900">
                    <Camera className="w-6 h-6 mb-1" />
                    <span className="text-[10px] font-medium">إضافة صورة</span>
                    <input type="file" accept="image/*" multiple onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex gap-3">
              <button
                onClick={() => setIsReturnModalOpen(false)}
                className="flex-1 py-3 rounded-xl font-bold text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                إلغاء
              </button>
              <button
                onClick={handleSubmitReturn}
                disabled={isSubmittingReturn || !selectedReturnItems.some(it => it.selected)}
                className="flex-1 py-3 rounded-xl font-bold text-sm bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isSubmittingReturn ? 'جاري الإرسال...' : 'تأكيد الطلب'}
              </button>
            </div>
          </div>
        </div>
      )}

</div>
  );
}
