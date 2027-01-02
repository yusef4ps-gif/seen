'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { 
  ShoppingBag, Search, Filter, Eye, CheckCircle2, 
  Clock, AlertTriangle, Printer, Phone, MessageSquare, 
  X, Check, DollarSign, Image as ImageIcon, ArrowLeft, RefreshCw,
  CalendarCheck, Download, FileText
} from 'lucide-react';
import { Store, Order, OrderStatus } from '@/lib/types';
import { updateOrderStatusAction, verifyPaymentProofAction, createOrderReturnAction, getOrderPaymentProofAction } from '@/app/actions/order';
import { formatCurrency } from '@/lib/currency-engine';
import { useStoreData, useStoreOrders } from '@/lib/swr-hooks';
import toast from 'react-hot-toast';

export default function MerchantOrdersPage() {
  const params = useParams();
  const slug = params.slug as string;

  const { store } = useStoreData(slug);
  const { orders = [], error: ordersError, isLoading, isValidating, mutate } = useStoreOrders(store?.id);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [proofCache, setProofCache] = useState<Record<string, string>>({});
  const [isLoadingProof, setIsLoadingProof] = useState(false);

  const openReceiptModalForOrder = async (order: Order) => {
    setSelectedOrder(order as any);
    setIsReceiptModalOpen(true);
    if (order.paymentProofUrl || proofCache[order.id] || !order.hasPaymentProof) return;
    setIsLoadingProof(true);
    try {
      const res = await getOrderPaymentProofAction(order.id);
      if (res.success && res.paymentProofUrl) {
        setProofCache((prev) => ({ ...prev, [order.id]: res.paymentProofUrl! }));
      }
    } catch {
      toast.error('تعذر تحميل صورة الإيصال، يرجى المحاولة مجدداً');
    } finally {
      setIsLoadingProof(false);
    }
  };

  const isServiceStore = (() => {
    if (!store) return false;
    const cfg: any = typeof store.themeConfig === 'string'
      ? (() => { try { return JSON.parse(store.themeConfig); } catch { return {}; } })()
      : store.themeConfig;
    return cfg?.storeType === 'SERVICE' || cfg?.presetId === 'service-expert';
  })();

  // Selected Order for detail / receipt inspection / printing
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnItems, setReturnItems] = useState<{index: number, quantity: number, item: any}[]>([]);
  const [returnReason, setReturnReason] = useState('');
  const [isReturning, setIsReturning] = useState(false);
  const [printFormat, setPrintFormat] = useState<'80mm' | 'A4'>('80mm');

  useEffect(() => {
    if (selectedOrder) {
      const updated = orders.find((o: any) => o.id === selectedOrder.id);
      if (updated) setSelectedOrder(updated as any);
    }
  }, [orders]);

  const refreshOrders = async () => {
    mutate();
  };

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    // Optimistic update
    mutate(
      orders.map((o: any) => o.id === orderId ? { ...o, status: newStatus } : o),
      false
    );

    const res = await updateOrderStatusAction(orderId, newStatus);
    if (!res.success) {
      alert(res.error || 'فشل تحديث حالة الطلب');
      mutate(); // Revert on failure
    } else {
      mutate(); // Revalidate with server on success
    }
  };

  const handleCreateReturn = async () => {
    if (!selectedOrder || returnItems.length === 0) return;
    setIsReturning(true);
    
    // Calculate refund amount
    const refundAmount = returnItems.reduce((sum, ri) => sum + (ri.item.price * ri.quantity), 0);
    
    const res = await createOrderReturnAction({
      orderId: selectedOrder.id,
      storeId: store!.id,
      refundAmount,
      reason: returnReason,
      items: returnItems
    });

    setIsReturning(false);
    if (res.success) {
      setIsReturnModalOpen(false);
      setSelectedOrder(null);
      setReturnItems([]);
      setReturnReason('');
      await refreshOrders();
    } else {
      alert(res.error || 'حدث خطأ أثناء معالجة المرتجع');
    }
  };

  const handleVerifyProof = async (orderId: string, status: 'verified' | 'rejected') => {
    await verifyPaymentProofAction(orderId, status);
    setIsReceiptModalOpen(false);
    await refreshOrders();
  };

  const handlePrint = () => {
    window.print();
  };

  const filteredOrders = orders.filter((o) => {
    const matchesSearch = o.orderNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          o.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          o.customerPhone.includes(searchTerm);
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (!store) return null;

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-brand-600" />
            <span>{isServiceStore ? 'إدارة ومعالجة الحجوزات والطلبات' : 'إدارة ومعالجة الطلبات'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isServiceStore
              ? 'متابعة الحجوزات والاستشارات، تدقيق إشعارات التحويل، وتأكيد التعاقدات'
              : 'متابعة دورة حياة الطلبات، تدقيق إشعارات التحويل، وطباعة الفواتير الحرارية'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => mutate()}
          disabled={isValidating}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin text-brand-600' : ''}`} />
          <span>{isValidating ? 'جاري التحديث...' : 'تحديث الطلبات'}</span>
        </button>
      </div>

      {ordersError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-rose-700 dark:text-rose-300">
            تعذر تحميل قائمة الطلبات بسبب ضعف الاتصال بقاعدة البيانات.
          </span>
          <button
            type="button"
            onClick={() => mutate()}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold transition-colors"
          >
            إعادة المحاولة 🔄
          </button>
        </div>
      )}

      {isLoading && orders.length === 0 && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slate-800 text-center text-xs font-bold text-slate-500 animate-pulse">
          جاري تحميل الطلبات بشكل خفيف...
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slate-800 space-y-3">
        
        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-3">
          {[
            { id: 'all', label: isServiceStore ? 'كافة الحجوزات والطلبات' : 'كافة الطلبات', count: orders.length },
            { id: 'pending_payment', label: isServiceStore ? 'بانتظار التحويل' : 'بانتظار التحويل', count: orders.filter(o => o.status === 'pending_payment').length },
            { id: 'new', label: isServiceStore ? 'حجوزات جديدة' : 'جديدة', count: orders.filter(o => o.status === 'new').length },
            { id: 'processing', label: isServiceStore ? 'قيد المراجعة والتنسيق' : 'قيد التجهيز', count: orders.filter(o => o.status === 'processing').length },
            { id: 'shipped', label: isServiceStore ? 'جلسات قيد التنفيذ' : 'تم الشحن', count: orders.filter(o => o.status === 'shipped').length },
            { id: 'delivered', label: isServiceStore ? 'مكتملة ومنجزة' : 'مكتملة', count: orders.filter(o => o.status === 'delivered').length },
            { id: 'cancelled', label: isServiceStore ? 'حجوزات ملغاة' : 'ملغي', count: orders.filter(o => o.status === 'cancelled').length },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusFilter === tab.id ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
          <input
            type="text"
            placeholder="بحث برقم الطلب، اسم العميل، أو الهاتف..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>

      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-3 px-4">رقم الطلب والتاريخ</th>
                <th className="py-3 px-4">العميل والهاتف</th>
                <th className="py-3 px-4">طريقة الدفع والإشعار</th>
                <th className="py-3 px-4">قيمة الطلب</th>
                <th className="py-3 px-4">حالة الطلب</th>
                <th className="py-3 px-4 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  
                  {/* Order Number & Date */}
                  <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                    <div>{order.orderNumber}</div>
                    <div className="text-[10px] text-slate-400 font-sans font-normal">
                      {new Date(order.createdAt).toLocaleDateString('ar-YE', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </td>

                  {/* Customer */}
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-800 dark:text-slate-200">{order.customerName}</div>
                    <div className="text-[10px] text-slate-500 font-mono" dir="ltr">{order.customerPhone}</div>
                  </td>

                  {/* Payment & Receipt */}
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-slate-700 dark:text-slate-300 capitalize">
                      {order.paymentMethod === 'kuraimi' ? 'الكريمي (حاسب)' :
                       order.paymentMethod === 'jawali' ? 'محفظة جوالي' :
                       order.paymentMethod === 'onecash' ? 'محفظة ون كاش' :
                       order.paymentMethod === 'floosak' ? 'محفظة فلوسك' :
                       order.paymentMethod === 'cod' ? 'الدفع عند الاستلام' : 
                       (!order.paymentMethod || String(order.paymentMethod) === 'undefined') ? 'غير محدد' : order.paymentMethod}
                    </div>

                    {(order.paymentProofUrl || order.hasPaymentProof) && (
                      <button
                        onClick={() => openReceiptModalForOrder(order as any)}
                        className={`mt-1 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          order.paymentProofStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse'
                        }`}
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>{order.paymentProofStatus === 'verified' ? 'تم تدقيق الإشعار ✓' : 'تدقيق إشعار التحويل ⚠️'}</span>
                      </button>
                    )}
                  </td>

                  {/* Total */}
                  <td className="py-3.5 px-4 font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(order.total, (order.currency || store.baseCurrency || 'SAR') as any)}
                  </td>

                  {/* Status Dropdown */}
                  <td className="py-3.5 px-4">
                    <select
                      value={order.status}
                      onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg border outline-none ${
                        order.status === 'delivered' ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-400' :
                        order.status === 'processing' ? 'bg-sky-50 text-sky-700 border-sky-300 dark:bg-sky-950 dark:text-sky-400' :
                        order.status === 'pending_payment' ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950 dark:text-amber-400' :
                        order.status === 'cancelled' ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950 dark:text-red-400' :
                        'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <option value="pending_payment">{isServiceStore ? 'بانتظار التحويل المالي' : 'بانتظار التحويل'}</option>
                      <option value="new">{isServiceStore ? 'حجز جديد' : 'طلب جديد'}</option>
                      <option value="processing">{isServiceStore ? 'قيد المراجعة والتنسيق' : 'قيد التجهيز'}</option>
                      <option value="shipped">{isServiceStore ? 'جلسة / خدمة قيد التنفيذ' : 'تم الشحن'}</option>
                      <option value="delivered">{isServiceStore ? 'خدمة مكتملة ومنجزة' : 'تم التسليم بنجاح'}</option>
                      <option value="cancelled">{isServiceStore ? 'حجز ملغي' : 'ملغي'}</option>
                    </select>
                  </td>

                  {/* Actions */}
                  <td className="py-3.5 px-4 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      
                      {/* View Details */}
                      <button
                        onClick={() => setSelectedOrder(order as any)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 transition-colors"
                        title="تفاصيل الطلب"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      {/* WhatsApp Direct */}
                      <a
                        href={`https://wa.me/${order.customerPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`مرحباً أخي/أختي ${order.customerName}، بخصوص طلبك رقم ${order.orderNumber} من متجر ${store.name}...`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 hover:bg-emerald-100 transition-colors"
                        title="مراسلة عبر WhatsApp"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </a>

                      {/* Print Invoice */}
                      <button
                        onClick={() => {
                          setSelectedOrder(order as any);
                          setIsPrintModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 transition-colors"
                        title="طباعة الفاتورة"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>

                    </div>
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && !isReceiptModalOpen && !isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white dark:bg-slateDark-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  تفاصيل الطلب #{selectedOrder.orderNumber}
                </h3>
                <span className="text-[11px] text-slate-500">
                  {new Date(selectedOrder.createdAt).toLocaleString('ar-YE')}
                </span>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              
              {/* Customer Box */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5 border border-slate-200 dark:border-slate-700">
                <div className="font-bold text-slate-900 dark:text-white">
                  {isServiceStore ? 'بيانات العميل والمستفيد:' : 'بيانات العميل والتوصيل:'}
                </div>
                <div className="text-slate-600 dark:text-slate-300">👤 <strong>الاسم:</strong> {selectedOrder.customerName}</div>
                <div className="text-slate-600 dark:text-slate-300 font-mono" dir="ltr">📞 <strong>الهاتف:</strong> {selectedOrder.customerPhone}</div>
                {!isServiceStore ? (
                  <div className="text-slate-600 dark:text-slate-300">📍 <strong>العنوان:</strong> {selectedOrder.city} - {selectedOrder.address}</div>
                ) : (
                  <div className="text-slate-600 dark:text-slate-300">📍 <strong>طريقة التنفيذ:</strong> تقديم واستلام الخدمة مباشرة / أونلاين</div>
                )}
                {selectedOrder.notes && (
                  <div className="text-amber-600 dark:text-amber-400 pt-1">📝 <strong>{isServiceStore ? 'تفاصيل الاستشارة / الملاحظة:' : 'ملاحظة:'}</strong> {selectedOrder.notes}</div>
                )}
              </div>

              {/* Items List */}
              <div className="space-y-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  {isServiceStore ? 'الخدمات والاستشارات المطلوبة:' : 'المنتجات المطلوبة:'}
                </div>
                {selectedOrder.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <img src={item.productImage} alt={item.productName} className="w-10 h-10 rounded-lg object-cover bg-white" />
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">{item.productName}</div>
                        {item.variantName && (
                          <div className="text-[10px] text-slate-400">الخيار: {item.variantName}</div>
                        )}
                        <div className="text-[10px] text-slate-500">الكمية: {item.quantity} × {formatCurrency(item.price, selectedOrder.currency)}</div>
                        {(item as any).digitalFileUrl && (
                          <div className="mt-1">
                            <a
                              href={(item as any).digitalFileUrl}
                              download={(item as any).digitalFileName || 'ملف_الخدمة.pdf'}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-[10px] font-bold hover:bg-teal-100 transition-colors"
                            >
                              <Download className="w-2.5 h-2.5" />
                              <span>تحميل الملف الرقمي ({(item as any).digitalFileName || 'PDF'}) 📥</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(item.total, selectedOrder.currency)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Total breakdown */}
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 space-y-1 font-semibold">
                <div className="flex justify-between">
                  <span className="text-slate-500">المجموع الفرعي:</span>
                  <span>{formatCurrency(selectedOrder.subtotal, selectedOrder.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">رسوم التوصيل:</span>
                  <span>{formatCurrency(selectedOrder.shippingCost, selectedOrder.currency)}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-emerald-600 dark:text-emerald-400 pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span>الإجمالي الكلي:</span>
                  <span>{formatCurrency(selectedOrder.total, selectedOrder.currency)}</span>
                </div>
              </div>

            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-between gap-2">
              {(selectedOrder.status === 'delivered' || selectedOrder.status === 'shipped') && (
                <button
                  onClick={() => {
                    setIsReturnModalOpen(true);
                    setReturnItems(selectedOrder.items.map((it: any, idx: number) => ({ index: idx, quantity: it.quantity, item: it })));
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-600 hover:bg-amber-100 flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إنشاء مرتجع</span>
                </button>
              )}

              <button
                onClick={() => {
                  setIsPrintModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-700 flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة الفاتورة</span>
              </button>

              <button
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                إغلاق
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Payment Receipt Proof Modal */}
      {isReceiptModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-md bg-white dark:bg-slateDark-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                تدقيق إشعار التحويل البنكي
              </h3>
              <button
                onClick={() => setIsReceiptModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                {isLoadingProof ? (
                  <div className="h-48 flex items-center justify-center text-slate-500 font-bold text-xs gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-brand-600" />
                    <span>جاري تحميل صورة إشعار التحويل...</span>
                  </div>
                ) : (selectedOrder.paymentProofUrl || proofCache[selectedOrder.id]) ? (
                  <img
                    src={selectedOrder.paymentProofUrl || proofCache[selectedOrder.id]}
                    alt="Receipt"
                    className="w-full h-64 object-contain"
                  />
                ) : (
                  <div className="h-40 flex items-center justify-center text-slate-400 font-bold text-xs">
                    لم يتم إرفاق صورة سند التحويل مع هذا الطلب
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 space-y-1">
                <div><strong>العميل:</strong> {selectedOrder.customerName} ({selectedOrder.customerPhone})</div>
                <div><strong>طريقة الدفع:</strong> {selectedOrder.paymentMethod === 'kuraimi' ? 'الكريمي' : selectedOrder.paymentMethod === 'jawali' ? 'جوالي' : selectedOrder.paymentMethod === 'cod' ? 'عند الاستلام' : !selectedOrder.paymentMethod ? 'غير محدد' : selectedOrder.paymentMethod}</div>
                <div><strong>المبلغ المطلوب:</strong> {formatCurrency(selectedOrder.total, selectedOrder.currency)}</div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => handleVerifyProof(selectedOrder.id, 'verified')}
                  className="py-2.5 px-4 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20"
                >
                  <Check className="w-4 h-4" />
                  <span>اعتماد التحويل ✓</span>
                </button>
                <button
                  onClick={() => handleVerifyProof(selectedOrder.id, 'rejected')}
                  className="py-2.5 px-4 rounded-xl font-bold bg-red-600 hover:bg-red-500 text-white flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  <span>رفض الإشعار</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Create Return Modal */}
      {isReturnModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white dark:bg-slateDark-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-amber-500" />
                <span>إنشاء مرتجع للطلب #{selectedOrder.orderNumber}</span>
              </h3>
              <button
                onClick={() => setIsReturnModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-400">
                <div className="font-bold mb-1">حدد الكميات المراد إرجاعها:</div>
                <div>المبلغ المسترد سيتم حسابه تلقائياً. لن يتم إعادة المنتجات للمخزون إلا بعد موافقتك.</div>
              </div>

              <div className="space-y-2">
                {selectedOrder.items.map((item, originalIdx) => {
                  const ri = returnItems.find(r => r.index === originalIdx);
                  const isReturning = !!ri && ri.quantity > 0;
                  return (
                    <div key={originalIdx} className={`p-3 rounded-xl border transition-colors ${isReturning ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-900/10' : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'}`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <img src={item.productImage} alt={item.productName} className="w-10 h-10 rounded-lg object-cover" />
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{item.productName}</div>
                            <div className="text-[10px] text-slate-500">{item.quantity} مطلوب × {formatCurrency(item.price, selectedOrder.currency)}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-[10px] font-bold text-slate-500">الكمية المرتجعة:</label>
                          <select
                            value={ri?.quantity || 0}
                            onChange={(e) => {
                              const q = parseInt(e.target.value);
                              const newArr = [...returnItems];
                              const existingIdx = newArr.findIndex(r => r.index === originalIdx);
                              if (existingIdx >= 0) {
                                newArr[existingIdx].quantity = q;
                              } else {
                                newArr.push({ index: originalIdx, quantity: q, item });
                              }
                              setReturnItems(newArr);
                            }}
                            className="px-2 py-1.5 rounded-lg border outline-none font-bold text-sm bg-white dark:bg-slateDark-900"
                          >
                            {Array.from({ length: item.quantity + 1 }).map((_, i) => (
                              <option key={i} value={i}>{i}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">السبب أو ملاحظات للمرتجع:</label>
                <textarea
                  rows={2}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="مثال: المنتج تالف أو لم يناسب الزبون..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                />
              </div>

              <div className="flex justify-between items-center p-3 rounded-xl bg-slate-100 dark:bg-slate-800 font-black text-sm text-slate-900 dark:text-white">
                <span>المبلغ المسترد:</span>
                <span className="text-amber-600 dark:text-amber-400">
                  {formatCurrency(returnItems.reduce((sum, r) => sum + (r.item.price * r.quantity), 0), selectedOrder.currency)}
                </span>
              </div>

              <button
                onClick={handleCreateReturn}
                disabled={isReturning || returnItems.every(r => r.quantity === 0)}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm transition-all disabled:opacity-50 flex justify-center items-center gap-2"
              >
                {isReturning ? 'جاري المعالجة...' : 'تأكيد إنشاء المرتجع'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Invoice Modal (A4 & 80mm POS Receipt) */}
      {isPrintModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-xl bg-white dark:bg-slateDark-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between no-print">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-brand-600" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  معاينة الفاتورة للطباعة
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPrintFormat('80mm')}
                  className={`px-3 py-1 text-xs font-bold rounded-lg ${printFormat === '80mm' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  بوليصة 80mm حرارية
                </button>
                <button
                  onClick={() => setPrintFormat('A4')}
                  className={`px-3 py-1 text-xs font-bold rounded-lg ${printFormat === 'A4' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  فاتورة A4 كاملة
                </button>
                <button
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Invoice Printable View */}
            <div className="p-6 max-h-[70vh] overflow-y-auto">
              <div className={`printable-invoice bg-white text-black p-6 rounded-2xl border border-slate-200 ${printFormat === '80mm' ? 'max-w-[320px] mx-auto text-xs' : 'max-w-full text-sm'}`}>
                
                {/* Header */}
                <div className="text-center pb-4 border-b border-dashed border-slate-400 space-y-1">
                  <h2 className="text-lg font-black">{store.name}</h2>
                  <p className="text-[11px] text-slate-600">{store.address}</p>
                  <p className="text-[11px] font-mono">هاتف: {store.phone}</p>
                  <div className="pt-2 font-mono font-bold text-sm">فاتورة رقم: #{selectedOrder.orderNumber}</div>
                  <div className="text-[10px] text-slate-500">{new Date(selectedOrder.createdAt).toLocaleString('ar-YE')}</div>
                </div>

                {/* Customer info */}
                <div className="py-3 border-b border-dashed border-slate-400 space-y-0.5 text-xs">
                  <div><strong>العميل:</strong> {selectedOrder.customerName}</div>
                  <div><strong>الهاتف:</strong> {selectedOrder.customerPhone}</div>
                  <div><strong>العنوان:</strong> {selectedOrder.city} - {selectedOrder.address}</div>
                  <div><strong>الدفع:</strong> {selectedOrder.paymentMethod === 'kuraimi' ? 'الكريمي' : selectedOrder.paymentMethod === 'jawali' ? 'جوالي' : selectedOrder.paymentMethod === 'cod' ? 'عند الاستلام' : !selectedOrder.paymentMethod ? 'غير محدد' : selectedOrder.paymentMethod}</div>
                </div>

                {/* Items Table */}
                <div className="py-3 border-b border-dashed border-slate-400 space-y-2">
                  <div className="font-bold text-xs">المنتجات:</div>
                  {selectedOrder.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between items-start text-xs">
                      <div>
                        <div>{it.productName}</div>
                        <div className="text-[10px] text-slate-500">{it.quantity} × {it.price} {selectedOrder.currency}</div>
                      </div>
                      <div className="font-bold">{it.total} {selectedOrder.currency}</div>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="py-3 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span>المجموع الفرعي:</span>
                    <span>{selectedOrder.subtotal} {selectedOrder.currency}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>التوصيل:</span>
                    <span>{selectedOrder.shippingCost} {selectedOrder.currency}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-1 border-t border-black">
                    <span>الإجمالي المستحق:</span>
                    <span>{selectedOrder.total} {selectedOrder.currency}</span>
                  </div>
                </div>

                <div className="text-center pt-4 text-[10px] text-slate-500 border-t border-dashed border-slate-400">
                  شكراً لتسوقكم معنا ✨ نتمنى لكم يوماً سعيداً!
                </div>

              </div>
            </div>

            {/* Print trigger button */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 no-print">
              <button
                onClick={handlePrint}
                className="px-6 py-2.5 rounded-xl font-bold text-xs bg-brand-600 hover:bg-brand-500 text-white flex items-center gap-2 shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>إرسال للطابعة الآن 🖨️</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
