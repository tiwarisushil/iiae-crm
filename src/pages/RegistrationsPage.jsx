import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ClipboardList, CheckCircle, XCircle, Phone, Mail, Search, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'react-hot-toast';
import RegistrationLeadModal from '../components/RegistrationLeadModal';
import DeleteRecordButton from '../components/DeleteRecordButton';
import MarkRegistrationPaidButton from '../components/MarkRegistrationPaidButton';
import CommentDateFilter, { commentDateParams, hasCommentDateFilter } from '../components/CommentDateFilter';

const PAGE_SIZES = [20, 50, 100];

const fileHref = (value) => {
  if (!String(value || '').startsWith('/uploads/')) return '';
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';
  return `${apiBase.replace(/\/api\/?$/, '')}${value}`;
};

const readPageSize = (value) => {
  const size = Number(value);
  return PAGE_SIZES.includes(size) ? size : PAGE_SIZES[0];
};

const RegistrationsPage = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const latestRequest = useRef(0);
  const activeTab = location.pathname.endsWith('/paid') ? 'paid' : 'unpaid';
  const search = searchParams.get('q') || '';
  const fromDate = searchParams.get('from') || '';
  const toDate = searchParams.get('to') || '';
  const phaseFilter = searchParams.get('phase') || '';
  const counsellorFilter = searchParams.get('counsellor') || '';
  const canFilterComments = ['admin', 'manager'].includes(user?.role);
  const commentPeriod = canFilterComments ? searchParams.get('commentDate') || '' : '';
  const commentFrom = commentPeriod === 'custom' ? searchParams.get('commentFrom') || '' : '';
  const commentTo = commentPeriod === 'custom' ? searchParams.get('commentTo') || '' : '';
  const commentDates = { period: commentPeriod, from: commentFrom, to: commentTo };
  const commentDateActive = hasCommentDateFilter(commentDates);
  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  const pageSize = readPageSize(searchParams.get('limit'));
  const [searchInput, setSearchInput] = useState(search);
  // Unpaid registrations are worked as leads: admin and manager pick each one's counsellor here.
  const canAssign = activeTab === 'unpaid' && ['admin', 'manager'].includes(user?.role);
  const [counsellors, setCounsellors] = useState([]);
  const [assigningId, setAssigningId] = useState('');
  const [detailId, setDetailId] = useState('');
  // Admins can delete registrations; the paid tab then gets an actions column
  const canDelete = user?.role === 'admin';
  const [phases, setPhases] = useState({ phases: [], hasUnphased: false });
  const showLastRemark = true;
  const tableColSpan = 4
    + (activeTab === 'unpaid' ? 1 : 0)
    + (showLastRemark ? 1 : 0)
    + 1
    + (canDelete ? 1 : 0);

  const patchParams = useCallback((updates, { resetPage = false } = {}) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(updates).forEach(([key, value]) => {
        const text = value == null ? '' : String(value).trim();
        if (!text || (key === 'page' && text === '1') || (key === 'limit' && Number(text) === PAGE_SIZES[0])) {
          next.delete(key);
        } else {
          next.set(key, text);
        }
      });
      if (resetPage) next.delete('page');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const goToTab = (tab) => {
    navigate({
      pathname: `/dashboard/registrations/${tab}`,
      search: location.search,
    });
  };

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() === search) return;
      patchParams({ q: searchInput.trim() }, { resetPage: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, patchParams]);

  useEffect(() => {
    fetchRegistrations();
  }, [activeTab, phaseFilter, commentPeriod, commentFrom, commentTo]);

  useEffect(() => {
    api.get('/registrations/phases')
      .then((response) => setPhases({ phases: response.data?.phases || [], hasUnphased: Boolean(response.data?.hasUnphased) }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!canAssign || counsellors.length) return;
    api.get('/users?role=counsellor')
      .then((response) => setCounsellors((response.data || []).filter((c) => c.status !== 'inactive')))
      .catch(() => {});
  }, [canAssign]);

  const fetchRegistrations = async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    try {
      // Fetch users with role student filtered by registration status
      const phaseQuery = phaseFilter ? `&examPhase=${encodeURIComponent(phaseFilter)}` : '';
      const commentQuery = new URLSearchParams(commentDateParams(commentDates)).toString();
      const query = `role=student&registrationFeePaid=${activeTab === 'paid'}${phaseQuery}`;
      const response = await api.get(`/users?${query}${commentQuery ? `&${commentQuery}` : ''}`);
      if (requestId === latestRequest.current) setStudents(response.data);
    } catch (error) {
      if (requestId === latestRequest.current) toast.error('Failed to load registrations');
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  };

  const matchesSearch = (student) => {
    const query = searchInput.trim().toLowerCase();
    if (!query) return true;
    const profile = student.profile || {};
    const haystack = [
      student.name,
      student.email,
      student.phone,
      profile.studentId,
      profile.examPhase,
      profile.registeredBy?.name,
      student.lead?.assignedTo?.name,
      student.lastRemark?.remark,
    ].join(' ').toLowerCase();
    if (haystack.includes(query)) return true;
    const digits = query.replace(/\D/g, '');
    return digits.length >= 3 && String(student.phone || '').replace(/\D/g, '').includes(digits);
  };

  const visibleStudents = students.filter((student) => {
    if (!matchesSearch(student)) return false;
    const registered = new Date(student.createdAt);
    if (Number.isNaN(registered.getTime())) return true;
    if (fromDate && registered < new Date(`${fromDate}T00:00:00`)) return false;
    if (toDate && registered > new Date(`${toDate}T23:59:59.999`)) return false;
    if (canAssign && counsellorFilter) {
      const owner = student.lead?.assignedTo?._id || '';
      if (counsellorFilter === 'none' ? owner : owner !== counsellorFilter) return false;
    }
    return true;
  });

  const total = visibleStudents.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const currentPage = Math.min(page, totalPages);
  const pagedStudents = visibleStudents.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    if (page > totalPages) patchParams({ page: String(totalPages) });
  }, [page, totalPages, patchParams]);

  const removeStudent = (studentId) => setStudents((current) => current.filter((item) => item._id !== studentId));

  const showRemark = (studentId, lastRemark) => {
    if (commentDateActive) {
      fetchRegistrations();
      return;
    }
    setStudents((current) => current.map((item) => (
      item._id === studentId ? { ...item, lastRemark } : item
    )));
  };

  const handleAssign = async (student, counsellorId) => {
    setAssigningId(student._id);
    try {
      const response = await api.post('/leads/registrations/assign', {
        studentIds: [student._id],
        counsellorId: counsellorId || null,
      });
      const counsellor = counsellors.find((c) => c._id === counsellorId);
      setStudents((current) => current.map((item) => (item._id === student._id
        ? { ...item, lead: { ...(item.lead || {}), assignedTo: counsellor ? { _id: counsellor._id, name: counsellor.name } : null } }
        : item)));
      toast.success(response.data?.message || 'Counsellor updated');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change the counsellor');
    } finally {
      setAssigningId('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-ame-orange" /> Candidate Registrations
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {user?.role === 'counsellor'
              ? (activeTab === 'unpaid'
                ? 'Unpaid registrations you converted or that were assigned to you. Open View to add remarks after each call and help them pay.'
                : 'Paid registrations you converted or that are assigned to you.')
              : 'Filled registration forms. Unpaid until the fee is marked paid. Admin and manager see every student.'}
          </p>
        </div>
        <div className="relative w-full shrink-0 sm:w-80">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Search registrations"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Name, phone, email, roll no"
            className="input-field w-full py-2 pl-8"
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 border-b border-slate-200 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-2 sm:flex">
          <button
            onClick={() => goToTab('paid')}
            className={`pb-3 text-[11px] sm:text-xs font-bold uppercase tracking-wide border-b-2 px-2 sm:px-6 text-center transition-all cursor-pointer ${
              activeTab === 'paid'
                ? 'border-ame-orange text-ame-orange'
                : 'border-transparent text-slate-500 hover:text-slate-600'
            }`}
          >
            Paid<span className="hidden sm:inline"> Registrations</span>
          </button>
          <button
            onClick={() => goToTab('unpaid')}
            className={`pb-3 text-[11px] sm:text-xs font-bold uppercase tracking-wide border-b-2 px-2 sm:px-6 text-center transition-all cursor-pointer ${
              activeTab === 'unpaid'
                ? 'border-ame-orange text-ame-orange'
                : 'border-transparent text-slate-500 hover:text-slate-600'
            }`}
          >
            Unpaid<span className="hidden sm:inline"> Registrations</span>
          </button>
        </div>
        <div className="flex flex-col gap-2 pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          {canFilterComments && (
            <CommentDateFilter
              value={commentDates}
              onChange={({ period, from, to }) => patchParams({
                commentDate: period,
                commentFrom: period === 'custom' ? from : '',
                commentTo: period === 'custom' ? to : '',
              }, { resetPage: true })}
            />
          )}
          {(phases.phases.length > 0 || phases.hasUnphased) && (
            <select
              aria-label="Filter by exam phase"
              value={phaseFilter}
              onChange={(e) => patchParams({ phase: e.target.value }, { resetPage: true })}
              className="input-field w-full py-2 sm:w-auto sm:min-w-[140px]"
            >
              <option value="">All phases</option>
              {phases.phases.map((phase) => <option key={phase} value={phase}>{phase}</option>)}
              {phases.hasUnphased && <option value="none">No phase (earlier)</option>}
            </select>
          )}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex">
            <input type="date" aria-label="Registered from" value={fromDate} max={toDate || undefined} onChange={(e) => patchParams({ from: e.target.value }, { resetPage: true })} className="input-field min-w-0 py-2 sm:w-[150px]" />
            <span className="text-center text-xs font-semibold text-slate-500">to</span>
            <input type="date" aria-label="Registered to" value={toDate} min={fromDate || undefined} onChange={(e) => patchParams({ to: e.target.value }, { resetPage: true })} className="input-field min-w-0 py-2 sm:w-[150px]" />
          </div>
          {canAssign && (
            <select
              aria-label="Filter by counsellor"
              value={counsellorFilter}
              onChange={(e) => patchParams({ counsellor: e.target.value }, { resetPage: true })}
              className="input-field w-full py-2 sm:w-auto sm:min-w-[160px]"
            >
              <option value="">All counsellors</option>
              <option value="none">Unassigned</option>
              {counsellors.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          )}
          {(fromDate || toDate) && (
            <button type="button" onClick={() => patchParams({ from: '', to: '' }, { resetPage: true })} className="text-left text-[11px] font-bold text-ame-orange hover:text-amber-700">
              All dates
            </button>
          )}
        </div>
      </div>

      {/* Roster list */}
      <div className="glass-card overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`w-full ${activeTab === 'unpaid' ? 'min-w-[1080px]' : 'min-w-[880px]'} text-left text-sm border-collapse`}>
              <thead className="brand-header">
                <tr className="font-semibold uppercase text-[11px] tracking-wide">
                  <th className="p-4 whitespace-nowrap">Candidate Profile</th>
                  <th className="p-4 whitespace-nowrap">Contact Details</th>
                  <th className="p-4 whitespace-nowrap">Exam Roll No</th>
                  {activeTab === 'unpaid' && <th className="p-4 whitespace-nowrap">Counsellor</th>}
                  {showLastRemark && <th className="p-4 whitespace-nowrap">{commentDateActive ? 'Matching Remark' : 'Last Remark'}</th>}
                  <th className="p-4 text-center whitespace-nowrap">Payment Status</th>
                  <th className="p-4 text-center whitespace-nowrap">Details</th>
                  {canDelete && <th className="p-4 text-right whitespace-nowrap">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {pagedStudents.length > 0 ? (
                  pagedStudents.map((student) => {
                    const profile = student.profile || {};
                    return (
                      <tr key={student._id} className="hover:bg-slate-50/50">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            {/* <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center font-bold text-blue-600 text-xs">
                              {student.name.split(' ').map(n=>n[0]).join('').toUpperCase()}
                            </div> */}
                            <div>
                              {student.listOnly ? (
                                <span className="font-bold text-slate-900 leading-tight capitalize">{student.name}</span>
                              ) : (
                                <Link to={`/dashboard/registrations/student/${student._id}`} className="font-bold text-slate-900 leading-tight capitalize hover:text-ame-orange">
                                  {student.name}
                                </Link>
                              )}
                              <p className="text-[11px] text-slate-500 font-semibold mt-0.5 uppercase">
                                Registered: {new Date(student.createdAt).toLocaleDateString()}
                              </p>
                              {profile.registeredBy?.name && (
                                <p className="text-[11px] text-slate-500 font-semibold mt-0.5">By {profile.registeredBy.name}</p>
                              )}
                              {fileHref(profile.acknowledgementUrl) && (
                                <a href={fileHref(profile.acknowledgementUrl)} target="_blank" rel="noreferrer" className="inline-block text-[11px] font-bold text-blue-600 mt-0.5 hover:underline">
                                  Acknowledgement PDF
                                </a>
                              )}
                              {(profile.extraAnswers || []).map((answer) => {
                                const href = fileHref(answer.value);
                                return (
                                  <p key={answer.fieldId} className="text-[11px] text-slate-500 mt-0.5">
                                    <span className="font-semibold">{answer.label}:</span>{' '}
                                    {href ? (
                                      <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-blue-600">Open file</a>
                                    ) : answer.value}
                                  </p>
                                );
                              })}
                            </div>
                          </div>
                        </td>
                        <td className="p-4 space-y-1">
                          <p className="flex items-center gap-1.5 text-slate-500 font-medium">
                            <Mail className="w-3.5 h-3.5 text-slate-500" /> {student.email}
                          </p>
                          <p className="flex items-center gap-1.5 text-slate-500 font-medium">
                            <Phone className="w-3.5 h-3.5 text-slate-500" /> {student.phone}
                          </p>
                        </td>
                        <td className="p-4 whitespace-nowrap font-mono font-bold text-slate-600">
                          {profile.studentId || 'Not Generated'}
                          {profile.examPhase && (
                            <p className="mt-0.5 font-sans text-[11px] font-semibold text-slate-500">{profile.examPhase}</p>
                          )}
                          {profile.currentExamPhase && (
                            <p className="mt-0.5 font-sans text-[11px] font-semibold text-blue-600">Registered again later ({profile.currentExamPhase})</p>
                          )}
                        </td>
                        {activeTab === 'unpaid' && (
                          <td className="p-4 whitespace-nowrap">
                            {canAssign ? (
                              <select
                                aria-label={`Counsellor for ${student.name}`}
                                value={student.lead?.assignedTo?._id || ''}
                                disabled={assigningId === student._id}
                                onChange={(e) => handleAssign(student, e.target.value)}
                                className="input-field min-w-[160px] py-1.5 text-sm disabled:opacity-60"
                              >
                                <option value="">Unassigned</option>
                                {/* Keep the current counsellor listed even if they are no longer active */}
                                {student.lead?.assignedTo && !counsellors.some((c) => c._id === student.lead.assignedTo._id) && (
                                  <option value={student.lead.assignedTo._id}>{student.lead.assignedTo.name}</option>
                                )}
                                {counsellors.map((c) => (
                                  <option key={c._id} value={c._id}>{c.name}</option>
                                ))}
                              </select>
                            ) : student.lead?.assignedTo?.name
                              ? <span className="font-semibold text-slate-900 capitalize">{student.lead.assignedTo.name}</span>
                              : <span className="text-slate-500">Unassigned</span>}
                          </td>
                        )}
                        {showLastRemark && (
                          <td className="p-4 max-w-[240px]">
                            {student.lastRemark ? (
                              <>
                                <p className="line-clamp-2 text-xs text-slate-700">{student.lastRemark.remark}</p>
                                <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                                  {student.lastRemark.caller} · {new Date(student.lastRemark.date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                                </p>
                              </>
                            ) : <span className="text-xs text-slate-500">No remarks yet</span>}
                          </td>
                        )}
                        <td className="p-4 text-center">
                          {profile.registrationFeePaid ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-100">
                                <CheckCircle className="w-3.5 h-3.5" /> PAID
                              </span>
                              {profile.registrationPaidBy?.name && !profile.currentExamPhase && (
                                <span className="text-[10px] font-semibold text-slate-500">Marked by {profile.registrationPaidBy.name}</span>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-100">
                              <XCircle className="w-3.5 h-3.5" /> UNPAID
                            </span>
                          )}
                        </td>
                        <td className="p-4">
                          {!student.listOnly && (
                            <div className="flex items-center justify-center">
                              <button
                                type="button"
                                aria-label={`View ${student.name}`}
                                onClick={() => setDetailId(student._id)}
                                className="btn-outline !h-8 !px-2.5 text-xs"
                              >
                                <Eye className="w-4 h-4" /> View
                              </button>
                            </div>
                          )}
                        </td>
                        {canDelete && (
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {activeTab === 'unpaid' && !profile.currentExamPhase && (
                                <MarkRegistrationPaidButton studentId={student._id} name={student.name} onPaid={() => removeStudent(student._id)} />
                              )}
                              <DeleteRecordButton
                                compact
                                kind="registration"
                                id={student._id}
                                name={student.name}
                                email={student.email}
                                phone={student.phone}
                                paid={activeTab === 'paid'}
                                onDeleted={() => removeStudent(student._id)}
                              />
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={tableColSpan} className="p-8 text-center text-slate-500 font-semibold">
                      {(searchInput.trim() || fromDate || toDate || counsellorFilter || phaseFilter || commentDateActive) ? 'No registrations match these filters.' : (user?.role === 'counsellor' ? `No ${activeTab} registrations for you yet.` : 'No registrations found in this category.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 p-4">
            <div className="flex items-center gap-3">
              <p className="text-xs text-slate-500 font-semibold">
                {total} registration{total === 1 ? '' : 's'} | Page {currentPage} of {totalPages}
              </p>
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(event) => patchParams({ limit: event.target.value }, { resetPage: true })}
                className="input-field !h-8 !w-auto text-xs"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>{size} per page</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => patchParams({ page: String(currentPage - 1) })}
                disabled={currentPage <= 1}
                className="btn-outline !h-8 !px-2.5 text-xs cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <button
                type="button"
                onClick={() => patchParams({ page: String(currentPage + 1) })}
                disabled={currentPage >= totalPages}
                className="btn-outline !h-8 !px-2.5 text-xs cursor-pointer disabled:opacity-40"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      {detailId && (
        <RegistrationLeadModal
          studentId={detailId}
          canOpenForm
          onClose={() => setDetailId('')}
          onRemarkAdded={showRemark}
        />
      )}
    </div>
  );
};

export default RegistrationsPage;
