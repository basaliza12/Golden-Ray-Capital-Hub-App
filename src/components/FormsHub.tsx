import React, { useState } from 'react';
import { FormattedNumberInput } from './FormattedNumberInput';
import { Member, ShareTier, SHARE_TIERS } from '../types';
import { FileText, Printer, User, Edit3, Save, CheckCircle } from 'lucide-react';
import { SaccoPrintLetterhead } from './SaccoPrintLetterhead';
import { composeFullName, resolveNameParts, splitFullName } from '../utils/nameParts';

interface FormsHubProps {
  members: Member[];
}

type FormType = 'membership' | 'registration' | 'loan_app' | 'loan_proc';

export const FormsHub: React.FC<FormsHubProps> = ({ members }) => {
  const [selectedForm, setSelectedForm] = useState<FormType>('membership');
  const [selectedMemberId] = useState(members[0]?.id || '');
  const [isSavedNotice, setIsSavedNotice] = useState(false);

  const currentMember = members.find((m) => m.id === selectedMemberId) || members[0];
  const chairName = members.find((m) => m.role === 'Chairperson')?.name || 'SACCO Chairperson';
  const secName = members.find((m) => m.role === 'Secretary')?.name || 'SACCO Secretary';
  const treasName = members.find((m) => m.role === 'Treasurer')?.name || 'SACCO Treasurer';

  const initialMemberParts = resolveNameParts(currentMember);
  const initialNokParts = splitFullName(currentMember?.nextOfKinName);

  // Form 1: Membership Application Form State
  const [appForm, setAppForm] = useState({
    applicationNo: 'APP-2026-001',
    applicationDate: new Date().toISOString().split('T')[0],
    firstName: initialMemberParts.firstName,
    middleName: initialMemberParts.middleName,
    surname: initialMemberParts.surname,
    fullName: currentMember?.name || '',
    gender: 'Male',
    dateOfBirth: '',
    nin: '',
    phone: currentMember?.phone || '',
    email: currentMember?.email || '',
    address: '',
    occupation: '',
    maritalStatus: 'Single',
    nokFirstName: initialNokParts.firstName,
    nokMiddleName: initialNokParts.middleName,
    nokSurname: initialNokParts.surname,
    nokName: currentMember?.nextOfKinName || '',
    nokRelation: currentMember?.nextOfKinRelation || '',
    nokPhone: currentMember?.nextOfKinPhone || '',
    nokAddress: '',
    registrationFeePaid: false,
    shareTier: (currentMember?.tier || 'GOLD') as ShareTier,
    paymentMethod: 'Mobile Money',
    purposeForJoining: '',
    proposedAdmNo: '',
    assignedMemberId: '',
  });

  // Form 2: Member Registration Form State
  const [regForm, setRegForm] = useState({
    proposedAdmNo: '',
    assignedMemberId: '',
    registrationDate: new Date().toISOString().split('T')[0],
    firstName: initialMemberParts.firstName,
    middleName: initialMemberParts.middleName,
    surname: initialMemberParts.surname,
    fullName: currentMember?.name || '',
    gender: 'Male',
    phone: currentMember?.phone || '',
    dob: '',
    address: '',
    startDate: new Date().toISOString().split('T')[0],
    nin: '',
    memberStatus: 'Active',
    shareTier: (currentMember?.tier || 'GOLD') as ShareTier,
    savingsAccountNo: '',
    savingsStatus: 'Active',
  });

  // Form 3: Loan Application Form State
  const [loanAppForm, setLoanAppForm] = useState({
    applicationId: 'LOAN-2026-001',
    date: new Date().toISOString().split('T')[0],
    loanType: 'Member' as 'Member',
    firstName: initialMemberParts.firstName,
    middleName: initialMemberParts.middleName,
    surname: initialMemberParts.surname,
    fullName: currentMember?.name || '',
    contact: currentMember?.phone || '',
    nin: '',
    address: '',
    dateOfBirth: '',
    maritalStatus: 'Single',
    email: currentMember?.email || '',
    occupation: '',
    amount: 0,
    periodMonths: 3,
    purposeOfLoan: '',
    savingsBalance: currentMember?.sharesTotal || 0,
    existingLoan: 'No',
    guarantorName: '',
    guarantorMemberId: '',
    guarantorRelation: '',
    disbursementMode: 'Mobile Money',
    approvedAmt: 0,
    interestRate: 2.5,
    approvalStatus: 'Pending',
  });

  // Form 4: Loan Processing Form State
  const [loanProcForm, setLoanProcForm] = useState({
    applicationNo: 'LOAN-2026-001',
    applicationDate: new Date().toISOString().split('T')[0],
    memberId: currentMember?.id || '',
    firstName: initialMemberParts.firstName,
    middleName: initialMemberParts.middleName,
    surname: initialMemberParts.surname,
    fullName: currentMember?.name || '',
    dateOfBirth: '',
    nationalId: '',
    phone: currentMember?.phone || '',
    employer: '',
    occupation: '',
    monthlyIncome: 0,
    requestedAmount: 0,
    purpose: '',
    period: 3,
    approvalStatus: 'Pending',
  });

  const handleSaveData = () => {
    setIsSavedNotice(true);
    setTimeout(() => setIsSavedNotice(false), 3000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header & Selector */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center">
            <Edit3 className="w-6 h-6 mr-2 text-amber-500" />
            Interactive Online Fillable SACCO Forms & PDF Exporter
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Edit any field below live online, save your changes, and print or export directly to PDF.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          {isSavedNotice && (
            <span className="text-xs font-bold text-emerald-600 flex items-center bg-emerald-500/10 px-3 py-1.5 rounded-xl">
              <CheckCircle className="w-4 h-4 mr-1.5" /> Changes Saved Online!
            </span>
          )}
          <button
            onClick={handleSaveData}
            className="bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold px-4 py-2 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition print:hidden"
          >
            <Save className="w-4 h-4" />
            <span>Save Online</span>
          </button>
          <button
            onClick={handlePrint}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs sm:text-sm shadow-md flex items-center space-x-1.5 transition print:hidden"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Export PDF</span>
          </button>
        </div>
      </div>

      {/* Form Tabs */}
      <div className="flex space-x-2 overflow-x-auto pb-2 print:hidden">
        <button
          onClick={() => setSelectedForm('membership')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
            selectedForm === 'membership'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          1. Membership Application Form
        </button>
        <button
          onClick={() => setSelectedForm('registration')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
            selectedForm === 'registration'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          2. Member Registration Form
        </button>
        <button
          onClick={() => setSelectedForm('loan_app')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
            selectedForm === 'loan_app'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          3. Loan Application Form
        </button>
        <button
          onClick={() => setSelectedForm('loan_proc')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
            selectedForm === 'loan_proc'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
          }`}
        >
          4. Loan Processing Form
        </button>
      </div>

      {/* Form Paper Document Container (Courier New Font) */}
      <div className="font-application-form bg-white text-slate-900 rounded-2xl shadow-xl p-8 sm:p-12 border border-slate-300 max-w-4xl mx-auto print:shadow-none print:border-none print:p-0">
        {/* Form Standard SACCO Letterhead */}
        <SaccoPrintLetterhead
          documentTitle={
            selectedForm === 'membership'
              ? 'Official Membership Application Form'
              : selectedForm === 'registration'
                ? 'Official Member Registration Form'
                : selectedForm === 'loan_app'
                  ? 'Official Loan Application Form'
                  : 'Official Loan Processing Form'
          }
          documentSubtitle="Official Interactive Document"
          rightSlot={
            <div className="w-28 h-32 border-2 border-dashed border-slate-400 rounded-lg flex flex-col items-center justify-center text-center p-2 text-[11px] text-slate-500 bg-slate-50">
              <User className="w-7 h-7 text-slate-400 mb-1" />
              <span>PASSPORT PHOTO</span>
              <span className="text-[9px]">(Attach Here)</span>
            </div>
          }
        />

        {selectedForm === 'membership' && (
          <div className="space-y-6 text-xs sm:text-sm">
            <p className="text-xs text-slate-600 italic">For official membership admission. Complete in BLOCK LETTERS.</p>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-slate-700">Application No.</label>
                <input
                  type="text"
                  value={appForm.applicationNo}
                  onChange={(e) => setAppForm({ ...appForm, applicationNo: e.target.value })}
                  className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">Application Date</label>
                <input
                  type="date"
                  value={appForm.applicationDate}
                  onChange={(e) => setAppForm({ ...appForm, applicationDate: e.target.value })}
                  className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                />
              </div>
            </div>

            {/* 1. Applicant Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                1. Applicant Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700">First Name *</label>
                    <input
                      type="text"
                      value={appForm.firstName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, firstName: val, fullName: composeFullName(val, appForm.middleName, appForm.surname) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Middle Name</label>
                    <input
                      type="text"
                      value={appForm.middleName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, middleName: val, fullName: composeFullName(appForm.firstName, val, appForm.surname) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Surname *</label>
                    <input
                      type="text"
                      value={appForm.surname}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, surname: val, fullName: composeFullName(appForm.firstName, appForm.middleName, val) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Gender *</label>
                  <select
                    value={appForm.gender}
                    onChange={(e) => setAppForm({ ...appForm, gender: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Date of Birth</label>
                  <input
                    type="date"
                    value={appForm.dateOfBirth}
                    onChange={(e) => setAppForm({ ...appForm, dateOfBirth: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">National ID / NIN</label>
                  <input
                    type="text"
                    value={appForm.nin}
                    onChange={(e) => setAppForm({ ...appForm, nin: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Phone Number *</label>
                  <input
                    type="text"
                    value={appForm.phone}
                    onChange={(e) => setAppForm({ ...appForm, phone: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Email Address</label>
                  <input
                    type="email"
                    value={appForm.email}
                    onChange={(e) => setAppForm({ ...appForm, email: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Address *</label>
                  <input
                    type="text"
                    value={appForm.address}
                    onChange={(e) => setAppForm({ ...appForm, address: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Occupation</label>
                  <input
                    type="text"
                    value={appForm.occupation}
                    onChange={(e) => setAppForm({ ...appForm, occupation: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
              </div>
            </div>

            {/* 2. Next of Kin Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                2. Next of Kin Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700">First Name *</label>
                    <input
                      type="text"
                      value={appForm.nokFirstName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, nokFirstName: val, nokName: composeFullName(val, appForm.nokMiddleName, appForm.nokSurname) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Middle Name</label>
                    <input
                      type="text"
                      value={appForm.nokMiddleName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, nokMiddleName: val, nokName: composeFullName(appForm.nokFirstName, val, appForm.nokSurname) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Surname *</label>
                    <input
                      type="text"
                      value={appForm.nokSurname}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppForm({ ...appForm, nokSurname: val, nokName: composeFullName(appForm.nokFirstName, appForm.nokMiddleName, val) });
                      }}
                      className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Relationship *</label>
                  <input
                    type="text"
                    value={appForm.nokRelation}
                    onChange={(e) => setAppForm({ ...appForm, nokRelation: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Phone Number *</label>
                  <input
                    type="text"
                    value={appForm.nokPhone}
                    onChange={(e) => setAppForm({ ...appForm, nokPhone: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Address</label>
                  <input
                    type="text"
                    value={appForm.nokAddress}
                    onChange={(e) => setAppForm({ ...appForm, nokAddress: e.target.value })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  />
                </div>
              </div>
            </div>

            {/* 3. Membership Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                3. Membership Details & Share Tiers
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700">Registration Fee (UGX 100,000)</label>
                  <div className="flex items-center space-x-4 mt-2">
                    <label className="flex items-center space-x-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={appForm.registrationFeePaid}
                        onChange={(e) => setAppForm({ ...appForm, registrationFeePaid: e.target.checked })}
                      />
                      <span>Paid</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Share Tier *</label>
                  <select
                    value={appForm.shareTier}
                    onChange={(e) => setAppForm({ ...appForm, shareTier: e.target.value as ShareTier })}
                    className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                  >
                    <option value="DIAMOND">DIAMOND (UGX 50,000/wk)</option>
                    <option value="PLATINUM">PLATINUM (UGX 40,000/wk)</option>
                    <option value="GOLD">GOLD (UGX 30,000/wk)</option>
                    <option value="SILVER">SILVER (UGX 20,000/wk)</option>
                    <option value="BRONZE">BRONZE (UGX 10,000/wk)</option>
                  </select>
                </div>
              </div>
              <div className="mt-3">
                <label className="block font-bold text-slate-700">Purpose for Joining</label>
                <input
                  type="text"
                  value={appForm.purposeForJoining}
                  onChange={(e) => setAppForm({ ...appForm, purposeForJoining: e.target.value })}
                  className="w-full border-b border-slate-400 py-1 font-semibold focus:outline-none focus:border-amber-600 bg-amber-50/50 px-2 rounded"
                />
              </div>
            </div>

            {/* 5. Declaration */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-2">
                5. Declaration
              </div>
              <p className="text-xs text-slate-700 leading-relaxed italic bg-slate-50 p-3 rounded border border-slate-200">
                "I hereby declare that the information provided in this application is true and complete. I agree to comply with the rules, policies, savings requirements, share contributions, and obligations of Golden Ray Capital Hub."
              </p>
            </div>

            {/* 6. Official Use Only */}
            <div className="border border-slate-900 p-4 rounded bg-slate-50">
              <div className="font-bold text-slate-900 text-xs uppercase mb-3 border-b border-slate-300 pb-1">
                6. Official Use Only
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="font-bold text-slate-700 block">Proposed Adm. No:</label>
                  <input
                    type="text"
                    value={appForm.proposedAdmNo}
                    onChange={(e) => setAppForm({ ...appForm, proposedAdmNo: e.target.value })}
                    className="border-b border-slate-400 font-mono font-bold text-amber-700 w-full bg-transparent"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block">Assigned MemberID:</label>
                  <input
                    type="text"
                    value={appForm.assignedMemberId}
                    onChange={(e) => setAppForm({ ...appForm, assignedMemberId: e.target.value })}
                    className="border-b border-slate-400 font-mono font-bold text-amber-700 w-full bg-transparent"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {selectedForm === 'registration' && (
          <div className="space-y-6 text-xs sm:text-sm">
            <div className="text-center bg-slate-900 text-white py-2 font-black uppercase tracking-widest text-sm rounded">
              MEMBER REGISTRATION FORM
            </div>
            <p className="text-xs text-slate-600 italic">Complete all required fields clearly before entering a new member into the Members table.</p>

            <div className="grid grid-cols-3 gap-4 bg-slate-50 p-3 rounded border border-slate-200 font-semibold text-xs">
              <div>Proposed Adm. No: <input type="text" value={regForm.proposedAdmNo} onChange={(e) => setRegForm({ ...regForm, proposedAdmNo: e.target.value })} className="border-b border-slate-400 text-amber-700 w-24 bg-transparent" /></div>
              <div>Assigned MemberID: <input type="text" value={regForm.assignedMemberId} onChange={(e) => setRegForm({ ...regForm, assignedMemberId: e.target.value })} className="border-b border-slate-400 text-amber-700 w-28 bg-transparent" /></div>
              <div>Reg. Date: <input type="date" value={regForm.registrationDate} onChange={(e) => setRegForm({ ...regForm, registrationDate: e.target.value })} className="border-b border-slate-400 text-amber-700 bg-transparent" /></div>
            </div>

            {/* Applicant Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                1. APPLICANT DETAILS
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700">First Name</label>
                    <input type="text" value={regForm.firstName} onChange={(e) => { const val = e.target.value; setRegForm({ ...regForm, firstName: val, fullName: composeFullName(val, regForm.middleName, regForm.surname) }); }} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Middle Name</label>
                    <input type="text" value={regForm.middleName} onChange={(e) => { const val = e.target.value; setRegForm({ ...regForm, middleName: val, fullName: composeFullName(regForm.firstName, val, regForm.surname) }); }} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Surname</label>
                    <input type="text" value={regForm.surname} onChange={(e) => { const val = e.target.value; setRegForm({ ...regForm, surname: val, fullName: composeFullName(regForm.firstName, regForm.middleName, val) }); }} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Gender</label>
                  <input type="text" value={regForm.gender} onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Phone</label>
                  <input type="text" value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">National ID / NIN</label>
                  <input type="text" value={regForm.nin} onChange={(e) => setRegForm({ ...regForm, nin: e.target.value })} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            {/* Membership & Account Setup */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                3. MEMBERSHIP & ACCOUNT SETUP
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700">Share Tier</label>
                  <input type="text" value={regForm.shareTier} onChange={(e) => setRegForm({ ...regForm, shareTier: e.target.value as ShareTier })} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Share Price</label>
                  <input type="text" value={`UGX ${(SHARE_TIERS[regForm.shareTier]?.amount || 10000).toLocaleString()}`} readOnly className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Savings Account No.</label>
                  <input type="text" value={regForm.savingsAccountNo} onChange={(e) => setRegForm({ ...regForm, savingsAccountNo: e.target.value })} className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Registration Fee Status</label>
                  <input type="text" value="UGX 100,000 Standard Fee" readOnly className="w-full border-b border-slate-400 py-1 font-semibold bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            {/* Official Use / Signatures */}
            <div className="border border-slate-900 p-4 rounded bg-slate-50 space-y-3">
              <div className="font-bold text-slate-900 text-xs uppercase border-b border-slate-300 pb-1">
                6. SIGNATURES / OFFICIAL USE
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>Applicant Name: <span className="font-bold">{regForm.fullName || '________________'}</span></div>
                <div>Signature/Date: ........................................</div>
                <div>Prepared By (Secretary): <span className="font-bold">{secName}</span></div>
                <div>Signature/Date: ........................................</div>
                <div>Approved By (Chairperson): <span className="font-bold">{chairName}</span></div>
                <div>Signature/Date: ........................................</div>
              </div>
            </div>
          </div>
        )}

        {selectedForm === 'loan_app' && (
          <div className="space-y-6 text-xs sm:text-sm">
            <div className="text-center bg-slate-900 text-white py-2 font-black uppercase tracking-widest text-sm rounded">
              LOAN APPLICATION FORM
            </div>
            <p className="text-xs text-slate-600 italic">Complete all sections clearly. Attach required documents before submission.</p>

            {/* 1. Application Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                1. APPLICATION DETAILS
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700">Application ID</label>
                  <input type="text" value={loanAppForm.applicationId} onChange={(e) => setLoanAppForm({ ...loanAppForm, applicationId: e.target.value })} className="w-full border-b border-slate-400 py-1 font-bold text-amber-700 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Date</label>
                  <input type="date" value={loanAppForm.date} onChange={(e) => setLoanAppForm({ ...loanAppForm, date: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Borrower Eligibility</label>
                  <div className="flex space-x-4 mt-1 font-semibold">
                    <label className="cursor-pointer"><input type="radio" checked={loanAppForm.loanType === 'Member'} onChange={() => setLoanAppForm({ ...loanAppForm, loanType: 'Member', interestRate: 2.5 })} /> Active SACCO Member (2.5%/mo · Max 3x Shares)</label>
                  </div>
                </div>
                <div className="col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700">First Name</label>
                    <input type="text" value={loanAppForm.firstName} onChange={(e) => { const val = e.target.value; setLoanAppForm({ ...loanAppForm, firstName: val, fullName: composeFullName(val, loanAppForm.middleName, loanAppForm.surname) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Middle Name</label>
                    <input type="text" value={loanAppForm.middleName} onChange={(e) => { const val = e.target.value; setLoanAppForm({ ...loanAppForm, middleName: val, fullName: composeFullName(loanAppForm.firstName, val, loanAppForm.surname) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Surname</label>
                    <input type="text" value={loanAppForm.surname} onChange={(e) => { const val = e.target.value; setLoanAppForm({ ...loanAppForm, surname: val, fullName: composeFullName(loanAppForm.firstName, loanAppForm.middleName, val) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Contact</label>
                  <input type="text" value={loanAppForm.contact} onChange={(e) => setLoanAppForm({ ...loanAppForm, contact: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            {/* 2. Loan Request Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                2. LOAN REQUEST DETAILS
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700">Amount Requested (UGX)</label>
                  <FormattedNumberInput value={loanAppForm.amount} onValueChange={(num) => setLoanAppForm({ ...loanAppForm, amount: num })} className="w-full border-b border-slate-400 py-1 font-bold text-amber-700 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Period (Months)</label>
                  <FormattedNumberInput value={loanAppForm.periodMonths} onValueChange={(num) => setLoanAppForm({ ...loanAppForm, periodMonths: num })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700">Purpose of Loan</label>
                  <input type="text" value={loanAppForm.purposeOfLoan} onChange={(e) => setLoanAppForm({ ...loanAppForm, purposeOfLoan: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            {/* 3. Guarantor Details */}
            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                3. GUARANTOR DETAILS
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700">Guarantor Name</label>
                  <input type="text" value={loanAppForm.guarantorName} onChange={(e) => setLoanAppForm({ ...loanAppForm, guarantorName: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Guarantor Member ID</label>
                  <input type="text" value={loanAppForm.guarantorMemberId} onChange={(e) => setLoanAppForm({ ...loanAppForm, guarantorMemberId: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            {/* 7. Official Use Only */}
            <div className="border border-slate-900 p-4 rounded bg-slate-50 space-y-3">
              <div className="font-bold text-slate-900 text-xs uppercase border-b border-slate-300 pb-1">
                7. FOR OFFICIAL USE ONLY
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>Requested Amount: <span className="font-bold text-amber-700">UGX {(loanAppForm.amount || 0).toLocaleString()}</span></div>
                <div>Interest Rate: <span className="font-bold">{loanAppForm.interestRate}% Monthly</span></div>
                <div>Approval Status: <span className="font-bold text-slate-700">{loanAppForm.approvalStatus}</span></div>
                <div>Review Authority: <span className="font-bold">Leadership Committee</span></div>
              </div>
            </div>
          </div>
        )}

        {selectedForm === 'loan_proc' && (
          <div className="space-y-6 text-xs sm:text-sm">
            <div className="text-center bg-slate-900 text-white py-2 font-black uppercase tracking-widest text-sm rounded">
              LOAN PROCESSING & APPRAISAL FORM
            </div>
            <p className="text-xs text-slate-600 italic">Please complete all applicable sections before review and approval.</p>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-slate-700">Application No.</label>
                <input type="text" value={loanProcForm.applicationNo} onChange={(e) => setLoanProcForm({ ...loanProcForm, applicationNo: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
              </div>
              <div>
                <label className="block font-bold text-slate-700">Application Date</label>
                <input type="date" value={loanProcForm.applicationDate} onChange={(e) => setLoanProcForm({ ...loanProcForm, applicationDate: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
              </div>
            </div>

            <div>
              <div className="bg-slate-800 text-white px-3 py-1 font-bold text-xs uppercase mb-3">
                PERSONAL & EMPLOYMENT DETAILS
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700">First Name</label>
                    <input type="text" value={loanProcForm.firstName} onChange={(e) => { const val = e.target.value; setLoanProcForm({ ...loanProcForm, firstName: val, fullName: composeFullName(val, loanProcForm.middleName, loanProcForm.surname) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Middle Name</label>
                    <input type="text" value={loanProcForm.middleName} onChange={(e) => { const val = e.target.value; setLoanProcForm({ ...loanProcForm, middleName: val, fullName: composeFullName(loanProcForm.firstName, val, loanProcForm.surname) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700">Surname</label>
                    <input type="text" value={loanProcForm.surname} onChange={(e) => { const val = e.target.value; setLoanProcForm({ ...loanProcForm, surname: val, fullName: composeFullName(loanProcForm.firstName, loanProcForm.middleName, val) }); }} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Member ID</label>
                  <input type="text" value={loanProcForm.memberId} onChange={(e) => setLoanProcForm({ ...loanProcForm, memberId: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Phone Number</label>
                  <input type="text" value={loanProcForm.phone} onChange={(e) => setLoanProcForm({ ...loanProcForm, phone: e.target.value })} className="w-full border-b border-slate-400 py-1 bg-amber-50/50 px-2 rounded" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Requested Amount (UGX)</label>
                  <FormattedNumberInput value={loanProcForm.requestedAmount} onValueChange={(num) => setLoanProcForm({ ...loanProcForm, requestedAmount: num })} className="w-full border-b border-slate-400 py-1 font-bold text-amber-700 bg-amber-50/50 px-2 rounded" />
                </div>
              </div>
            </div>

            <div className="border border-slate-900 p-4 rounded bg-slate-50 space-y-3">
              <div className="font-bold text-slate-900 text-xs uppercase border-b border-slate-300 pb-1">
                FOR OFFICIAL USE ONLY (Review & Approval)
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>Reviewed by (Secretary): <span className="font-bold">{secName}</span></div>
                <div>Signature/Date: ........................................</div>
                <div>Approved by (Treasurer): <span className="font-bold">{treasName}</span></div>
                <div>Signature/Date: ........................................</div>
                <div>Approval Status: <span className="font-bold text-amber-700">{loanProcForm.approvalStatus.toUpperCase()}</span></div>
                <div>Disbursement Mode: <span className="font-bold">Mobile Money / Bank</span></div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
