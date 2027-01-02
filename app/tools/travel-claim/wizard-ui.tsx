/**
 * Building blocks shared by the page and the steps of the Travel Claim Generator.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  Plane,
  MapPin,
  Clock,
  FileText,
  User,
  Ship,
  Trash2,
  Check,
  AlertCircle,
  Info,
  DollarSign,
  Car,
  Train,
  Bus,
  Home,
  Hotel,
  GraduationCap,
  Users,
  Navigation,
  UploadCloud,
} from 'lucide-react';
import { parseISO } from 'date-fns';
import {
  TravelClaimForm,
  ItineraryLeg,
  AdditionalExpense,
  WizardStep,
  LocationType,
  TransportType,
  ReceiptItem,
  TIMEZONE_OPTIONS,
} from './types';
import { calculateTotalTravelTime } from './comp-time-utils';
import type { FieldNotice } from './field-notices';
import { isReceiptOnClaim, receiptExpenseId } from './expense-utils';

// WIZARD STEPS CONFIGURATION
// ============================================

export const WIZARD_STEPS: {
  key: WizardStep;
  label: string;
  icon: React.ReactNode;
}[] = [
  { key: 'intake', label: 'Start', icon: <UploadCloud className="w-4 h-4" /> },
  { key: 'overview', label: 'Trip Info', icon: <User className="w-4 h-4" /> },
  {
    key: 'itinerary',
    label: 'Itinerary',
    icon: <MapPin className="w-4 h-4" />,
  },
  {
    key: 'expenses',
    label: 'Expenses',
    icon: <DollarSign className="w-4 h-4" />,
  },
  { key: 'comptime', label: 'Comp Time', icon: <Clock className="w-4 h-4" /> },
  { key: 'review', label: 'Review', icon: <FileText className="w-4 h-4" /> },
];

// ============================================
// HELPER COMPONENTS
// ============================================

/** Progress indicator showing current step */
export function StepIndicator({
  currentStep,
  completedSteps,
  onStepClick,
}: {
  currentStep: WizardStep;
  completedSteps: WizardStep[];
  onStepClick: (step: WizardStep) => void;
}) {
  const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);

  return (
    <div className="flex items-start justify-between mb-8">
      {WIZARD_STEPS.map((step, index) => {
        const isCompleted = completedSteps.includes(step.key);
        const isCurrent = step.key === currentStep;
        const isPast = index < currentIndex;
        const isClickable = isCompleted || isPast || isCurrent;

        return (
          <React.Fragment key={step.key}>
            <button
              onClick={() => isClickable && onStepClick(step.key)}
              disabled={!isClickable}
              className={`flex flex-col items-center gap-1 transition-all ${
                isClickable
                  ? 'cursor-pointer hover:scale-105'
                  : 'cursor-not-allowed opacity-50'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                  isCurrent
                    ? 'bg-violet-600 text-white shadow-lg shadow-violet-200'
                    : isCompleted || isPast
                    ? 'bg-violet-100 text-violet-600'
                    : 'bg-gray-100 text-gray-400'
                }`}
              >
                {isCompleted ? <Check className="w-5 h-5" /> : step.icon}
              </div>
              <span
                className={`text-xs font-medium ${
                  isCurrent
                    ? 'text-violet-600'
                    : isPast || isCompleted
                    ? 'text-gray-600'
                    : 'text-gray-400'
                }`}
              >
                {step.label}
              </span>
            </button>

            {index < WIZARD_STEPS.length - 1 && (
              <div
                className={`flex-1 h-0.5 mx-0.5 sm:mx-2 mt-5 ${
                  index < currentIndex ? 'bg-violet-300' : 'bg-gray-200'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

/** Card wrapper with optional gradient header */
export function SectionCard({
  title,
  icon,
  children,
  className = '',
}: {
  title?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden ${className}`}
    >
      {title && (
        <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-gray-50 border-b border-gray-100">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2">
            {icon}
            {title}
          </h3>
        </div>
      )}
      <div className="p-6">{children}</div>
    </div>
  );
}

/** Styled select dropdown */
export function Select({
  id,
  value,
  onChange,
  options,
  className = '',
  placeholder = 'Select...',
}: {
  id: string;
  value: string | number;
  onChange: (value: string) => void;
  options: { value: string | number; label: string }[];
  className?: string;
  placeholder?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white 
        focus:ring-2 focus:ring-violet-500 focus:border-violet-500 
        transition-all text-gray-900 ${className}`}
    >
      <option value="">{placeholder}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

/** Styled text input */
/** Entries that look wrong. Each Input shows the one with its id. */
export const FieldNotices = createContext<FieldNotice[]>([]);

export function Input({
  id,
  type = 'text',
  value,
  onChange,
  placeholder = '',
  className = '',
  required = false,
  min,
  max,
  step,
}: {
  id: string;
  type?: string;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
}) {
  const [isTyping, setIsTyping] = useState(false);
  // Waits for a pause, so half an entry isn't called wrong. Not for leaving the field, because
  // a notice appearing then would move the button being clicked.
  useEffect(() => {
    if (!isTyping) return;
    const pause = setTimeout(() => setIsTyping(false), 1000);
    return () => clearTimeout(pause);
  }, [isTyping, value]);
  const notice = useContext(FieldNotices).find((item) => item.id === id)?.text;
  const shownNotice = isTyping ? undefined : notice;

  return (
    <>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => {
          setIsTyping(true);
          onChange(e.target.value);
        }}
        placeholder={placeholder}
        required={required}
        min={min}
        max={max}
        step={step}
        aria-describedby={`notice-${id}`}
        className={`w-full px-4 py-2.5 rounded-lg border bg-white 
          focus:ring-2 focus:ring-violet-500 focus:border-violet-500 
          transition-all text-gray-900 placeholder:text-gray-400 
          ${shownNotice ? 'border-amber-400' : 'border-gray-200'} ${className}`}
      />
      {/* Always here, because screen readers only announce changes inside one they know about */}
      <p id={`notice-${id}`} role="status" className="text-xs text-amber-700">
        {shownNotice && <span className="mt-1 block">{shownNotice}</span>}
      </p>
    </>
  );
}

/** Info/Warning/Success box */
export function InfoBox({
  type = 'info',
  children,
}: {
  type?: 'info' | 'warning' | 'success';
  children: React.ReactNode;
}) {
  const styles = {
    info: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-amber-50 border-amber-200 text-amber-800',
    success: 'bg-green-50 border-green-200 text-green-800',
  };

  const icons = {
    info: <Info className="w-4 h-4 text-blue-500" />,
    warning: <AlertCircle className="w-4 h-4 text-amber-500" />,
    success: <Check className="w-4 h-4 text-green-500" />,
  };

  return (
    <div
      className={`flex items-start gap-3 p-4 rounded-lg border ${styles[type]}`}
    >
      <div className="mt-0.5">{icons[type]}</div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

/** Get icon for location type */
export function getLocationIcon(type: LocationType): React.ReactNode {
  const iconClass = 'w-4 h-4';
  switch (type) {
    case 'HOR':
      return <Home className={iconClass} />;
    case 'Ship':
      return <Ship className={iconClass} />;
    case 'Airport':
      return <Plane className={iconClass} />;
    case 'Training':
      return <GraduationCap className={iconClass} />;
    case 'Hotel':
      return <Hotel className={iconClass} />;
    case 'ContractHotel':
      return <Hotel className={iconClass} />;
    case 'Conference':
      return <Users className={iconClass} />;
    default:
      return <MapPin className={iconClass} />;
  }
}

/** Get icon for transport type */
export function getTransportIcon(type: TransportType): React.ReactNode {
  const iconClass = 'w-4 h-4';
  switch (type) {
    case 'govt-ticket-flight':
    case 'commercial-flight-reimburse':
    case 'govt-aircraft':
      return <Plane className={iconClass} />;
    case 'taxi-uber':
    case 'rental-car':
    case 'pov-auto':
    case 'pov-motorcycle':
    case 'govt-vehicle':
      return <Car className={iconClass} />;
    case 'commercial-train-reimburse':
      return <Train className={iconClass} />;
    case 'commercial-bus-reimburse':
    case 'govt-bus':
      return <Bus className={iconClass} />;
    case 'ferry':
    case 'msc-navy-ship':
      return <Ship className={iconClass} />;
    default:
      return <Navigation className={iconClass} />;
  }
}

// ============================================
// DATE/TIME PICKER COMPONENT
// ============================================

interface DateTimePickerProps {
  dateValue: string;
  timeValue: string;
  timezoneValue: string;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  onTimezoneChange: (tz: string) => void;
  dateLabel: string;
  timeLabel: string;
  id: string;
}

export function DateTimePicker({
  dateValue,
  timeValue,
  timezoneValue,
  onDateChange,
  onTimeChange,
  onTimezoneChange,
  dateLabel,
  timeLabel,
  id,
}: DateTimePickerProps) {
  return (
    <div className="space-y-3">
      {/* Date Input */}
      <div>
        <label
          htmlFor={`${id}-date`}
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          {dateLabel}
        </label>
        <Input id={`${id}-date`} type="date" value={dateValue} onChange={onDateChange} />
      </div>

      {/* Time Input */}
      <div>
        <label
          htmlFor={`${id}-time`}
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          {timeLabel}
        </label>
        <input
          id={`${id}-time`}
          type="time"
          value={timeValue}
          onChange={(e) => onTimeChange(e.target.value)}
          className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white 
            focus:ring-2 focus:ring-violet-500 focus:border-violet-500 
            transition-all text-gray-900"
        />
      </div>

      {/* Timezone Select */}
      <div>
        <label
          htmlFor={`${id}-tz`}
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Time Zone
        </label>
        <Select
          id={`${id}-tz`}
          value={timezoneValue}
          onChange={onTimezoneChange}
          options={TIMEZONE_OPTIONS}
        />
      </div>
    </div>
  );
}

// ============================================
// USED BY MORE THAN ONE STEP
// ============================================

/** What every step gets: the claim so far, and a way to change it */
export interface ClaimStepProps {
  formData: TravelClaimForm;
  setFormData: React.Dispatch<React.SetStateAction<TravelClaimForm>>;
}

/** Shown above every upload area, because the documents hold personal details */
export function UploadNotice() {
  return (
    <p className="mb-4 text-sm text-gray-600">
      Your files are sent to OpenAI to be read, and OpenAI can keep them for up to 30 days. CIVSail
      only keeps them if you finalize your claim, which saves them to your account in one PDF. You
      can delete it there. Check everything that gets filled in.
    </p>
  );
}

/** An upload area that files can be dropped on. The file input inside still works as usual. */
export function DropZone({
  accept,
  multiple = false,
  onFiles,
  className = '',
  children,
}: {
  accept: 'application/pdf' | 'application/pdf,image/*';
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const [isOver, setIsOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The browser only applies the input's file types to chosen files, not dropped ones
  const isAccepted = (file: File) =>
    file.type === 'application/pdf' ||
    (accept !== 'application/pdf' &&
      // Windows gives HEIC photos no type
      (file.type.startsWith('image/') || /\.heic$/i.test(file.name)));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    if (files.length > 1 && !multiple) {
      setProblem('Drop one file at a time here.');
    } else if (!files.every(isAccepted)) {
      setProblem(
        accept === 'application/pdf'
          ? 'This needs to be a PDF.'
          : 'Use a PDF or a picture, such as a JPG or PNG.'
      );
    } else {
      setProblem(null);
      onFiles(files);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDrop={handleDrop}
      onChange={() => setProblem(null)}
      className={`${className} ${isOver ? 'ring-2 ring-blue-500' : ''}`}
    >
      {children}
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {problem}
        </p>
      )}
    </div>
  );
}

export const legNumbersWhere = (
  itinerary: ItineraryLeg[],
  matches: (leg: ItineraryLeg) => boolean
) => itinerary.flatMap((leg, index) => (matches(leg) ? [index + 1] : []));

/** "leg 2" or "legs 2, 3" */
export const formatLegList = (legNumbers: number[]) =>
  `${legNumbers.length === 1 ? 'leg' : 'legs'} ${legNumbers.join(', ')}`;

/** Without this, a missing time or a wrong time zone would quietly lower the comp time */
export function UncountedLegsWarning({ itinerary }: { itinerary: ItineraryLeg[] }) {
  const uncounted = legNumbersWhere(itinerary, (leg) => calculateTotalTravelTime(leg) === 0);
  if (uncounted.length === 0) return null;
  return (
    <InfoBox type="warning">
      No comp time is counted for {formatLegList(uncounted)}. On the Itinerary step, check that
      the dates, times and time zones are filled in, and that you arrive after you depart.
    </InfoBox>
  );
}

export function ExpenseRows({ expenses }: { expenses: AdditionalExpense[] }) {
  return (
    <ul className="divide-y divide-gray-100">
      {expenses.map((expense) => (
        <li key={expense.id} className="flex items-center justify-between gap-4 py-2 text-sm">
          <div className="min-w-0">
            <p className="font-medium text-gray-900 break-words">
              {expense.description || 'No description'}
            </p>
            <p className="text-xs text-gray-500">
              {expense.date ? parseISO(expense.date).toLocaleDateString() : 'No date'}
              {' • '}
              {expense.paidWithGTCC ? 'Paid with GTCC' : 'Paid out of pocket'}
            </p>
          </div>
          <p className="font-medium text-gray-900">${expense.amount.toFixed(2)}</p>
        </li>
      ))}
    </ul>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="text-red-600 hover:bg-red-50 p-1 rounded transition-colors"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );
}

export function RemoveReceiptButton({
  receipt,
  formData,
  setFormData,
}: ClaimStepProps & { receipt: ReceiptItem }) {
  // Also removes the expense made from it, so a wrong file can't leave a charge behind.
  const removeReceipt = () => {
    setFormData((prev) => ({
      ...prev,
      receipts: (prev.receipts ?? []).filter((item) => item.id !== receipt.id),
      additionalExpenses: prev.additionalExpenses.filter(
        (exp) => exp.id !== receiptExpenseId(receipt.id)
      ),
    }));
  };

  const label = `Remove ${receipt.fileName}${
    isReceiptOnClaim(formData, receipt) ? ' and its expense' : ''
  }`;
  return <RemoveButton label={label} onClick={removeReceipt} />;
}
