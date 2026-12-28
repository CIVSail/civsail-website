'use client';

/**
 * Travel Claim Generator - Main Page Component
 *
 * A step-by-step wizard for creating DD 1351-2 travel vouchers
 * and Comp Time for Travel request forms.
 */

import React, { useState, useEffect } from 'react';
import {
  Plane,
  MapPin,
  Clock,
  FileText,
  User,
  Building2,
  Ship,
  ChevronRight,
  ChevronDown,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Info,
  DollarSign,
  Calendar,
  Edit3,
  Car,
  Train,
  Bus,
  Home,
  Hotel,
  GraduationCap,
  Users,
  Navigation,
  CircleDot,
  ArrowRight,
  UploadCloud,
} from 'lucide-react';

import {
  TravelClaimForm,
  ItineraryLeg,
  AdditionalExpense,
  TravelerInfo,
  WizardStep,
  LocationType,
  TransportType,
  StopReason,
  Location,
  ReceiptItem,
  ReceiptCategory,
  LOCATION_OPTIONS,
  TRANSPORT_OPTIONS,
  STOP_REASON_OPTIONS,
  PURPOSE_OPTIONS,
  TIMEZONE_OPTIONS,
  getLocationLabel,
  getLocationPlaceholder,
} from './types';

import {
  calculateAllCompTime,
  formatHoursDisplay,
  formatDecimalHours,
  calculateTotalTravelTime,
  isWaitingStop,
} from './comp-time-utils';
import { useClaimDraft } from './use-claim-draft';
import { calculateGtccTotal, getClaimExpenses, getItineraryExpenses } from './expense-utils';

import { FormFillError, generateAndDownloadPDFs, generateTravelClaimPackage } from './pdf-generator';
import { parseISO } from 'date-fns';
import { createPayClient } from '@/lib/supabase/pay-client';
import { createClient } from '@/lib/supabase/client';
import SaveToAccount from '@/components/tools/SaveToAccount';
import { parseItineraryFromOcrText } from './itinerary-parser';
import { extractTextFromPdf } from '@/lib/ocr/pdf-text';
import { parseReceiptText } from './receipt-parser';
// ============================================
// WIZARD STEPS CONFIGURATION
// ============================================

const WIZARD_STEPS: {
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
function StepIndicator({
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
    <div className="flex items-center justify-between mb-8">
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
                className={`flex-1 h-0.5 mx-2 ${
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
function SectionCard({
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
function Select({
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
function Input({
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
  return (
    <input
      id={id}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      min={min}
      max={max}
      step={step}
      className={`w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white 
        focus:ring-2 focus:ring-violet-500 focus:border-violet-500 
        transition-all text-gray-900 placeholder:text-gray-400 ${className}`}
    />
  );
}

/** Info/Warning/Success box */
function InfoBox({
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
function getLocationIcon(type: LocationType): React.ReactNode {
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
function getTransportIcon(type: TransportType): React.ReactNode {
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

function DateTimePicker({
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
        <input
          id={`${id}-date`}
          type="date"
          value={dateValue}
          onChange={(e) => onDateChange(e.target.value)}
          className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white 
            focus:ring-2 focus:ring-violet-500 focus:border-violet-500 
            transition-all text-gray-900"
        />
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
// MAIN COMPONENT
// ============================================

/** Starting time zone for the first leg. MSC's main office is in Norfolk. */
const DEFAULT_TIMEZONE = 'America/New_York';

const DRAFT_STATUS_TEXT = {
  saving: 'Saving draft...',
  account: 'Draft saved to your account.',
  browser: 'Draft saved in this browser.',
  offline:
    "We couldn't reach your account, so your draft is saved in this browser. We'll try again when you make a change.",
  conflict:
    'Your account has a different draft, so this one is only saved in this browser. Reload the page to choose which one to keep.',
  failed: "We can't save your draft. Download your forms before you leave this page.",
};

const DRAFT_NOTICE_TEXT = {
  unreadable: "We couldn't open your saved draft. Starting a new claim will replace it.",
  'account-unreachable':
    "We couldn't check your account for a saved draft. Reload the page to try again.",
  'delete-failed': "We couldn't delete your draft. Check your connection and try again.",
};

export default function TravelClaimGenerator() {
  // Wizard state
  const [currentStep, setCurrentStep] = useState<WizardStep>('intake');
  const [completedSteps, setCompletedSteps] = useState<WizardStep[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [intakeMode, setIntakeMode] = useState<'ocr' | 'manual' | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState({
    orders: 'idle',
    itinerary: 'idle',
    receipts: 'idle',
  } as Record<'orders' | 'itinerary' | 'receipts', 'idle' | 'uploading' | 'extracting' | 'ready' | 'error'>);
  const [uploadErrors, setUploadErrors] = useState({
    orders: null,
    itinerary: null,
    receipts: null,
  } as Record<'orders' | 'itinerary' | 'receipts', string | null>);
  // File names shown next to each upload box (null until a file is chosen).
  // Receipts are listed from formData.receipts, so each one can be removed.
  const [uploadFiles, setUploadFiles] = useState<{
    orders: string | null;
    itinerary: string | null;
  }>({
    orders: null,
    itinerary: null,
  });

  // Leg editing state
  const [editingLegId, setEditingLegId] = useState<string | null>(null);
  const [editingLegFromSummary, setEditingLegFromSummary] = useState<
    string | null
  >(null);

  // Form data
  const [formData, setFormData] = useState<TravelClaimForm>({
    traveler: {
      firstName: '',
      middleInitial: '',
      lastName: '',
      grade: 7,
      position: '',
      dodId: '',
      email: '',
      phone: '',
      street: '',
      city: '',
      state: '',
      zip: '',
      isMasterOrChiefEngineer: false,
      workSchedule: '0800-1630',
    },
    tripStart: { type: 'HOR', details: '' },
    tripEnd: { type: 'Airport', details: '' },
    authorizationNumber: '',
    travelOrdersIssued: true,
    purpose: '',
    customPurpose: '',
    travelType: 'CONUS',
    receivedAdvance: false,
    advanceAmount: 0,
    itinerary: [],
    additionalExpenses: [],
    receipts: [],
  });

  const draft = useClaimDraft({ currentStep, completedSteps, intakeMode, formData }, (saved) => {
    setFormData(saved.formData);
    setCurrentStep(saved.currentStep);
    setCompletedSteps(saved.completedSteps);
    setIntakeMode(saved.intakeMode);
  });

  // Positions from Supabase
  const [positions, setPositions] = useState<string[]>([]);
  const [positionsLoading, setPositionsLoading] = useState(true);

// Fetch positions on mount
  useEffect(() => {
    async function loadPositions() {
    try {
      const client = createPayClient();
      const { data: jobsData, error: jobsError } = await client
        .from('jobs')
        .select('"Position Title"');
      // Supabase returns errors instead of throwing them, so the fallback below needs this
      if (jobsError) throw jobsError;
      
      if (jobsData) {
        setPositions(jobsData.map((j: { 'Position Title': string }) => j['Position Title']));
      }
    } catch (e) {
      console.warn('Could not load positions:', e);
      // Fallback
      setPositions([
        'Able Seaman', 'Boatswain', 'Chief Engineer', 'Chief Mate',
        'Chief Steward', 'Electrician', 'Master', 'Oiler', 'Other'
      ]);
    } finally {
      setPositionsLoading(false);
    }
  }
  
  loadPositions();
}, []);

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('profiles')
          .select('first_name,last_name,ship_email,email,phone')
          .eq('user_id', user.id)
          .maybeSingle();

        if (error || !data) return;

        setFormData((prev) => {
          const next = { ...prev };
          let applied = false;

          if (!prev.traveler.firstName && data.first_name) {
            next.traveler.firstName = data.first_name;
            applied = true;
          }
          if (!prev.traveler.lastName && data.last_name) {
            next.traveler.lastName = data.last_name;
            applied = true;
          }

          const emailValue = data.ship_email || data.email;
          if (!prev.traveler.email && emailValue) {
            next.traveler.email = emailValue;
            applied = true;
          }
          if (!prev.traveler.phone && data.phone) {
            next.traveler.phone = data.phone;
            applied = true;
          }

          if (applied && isMounted) {
            setProfileNotice('Profile details loaded from your account.');
          }

          return next;
        });
      } catch (err) {
        console.warn('Failed to load profile details:', err);
      }
    }

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  // ============================================
  // NAVIGATION HANDLERS
  // ============================================

  const goToStep = (step: WizardStep) => {
    // Mark current step as completed
    if (!completedSteps.includes(currentStep)) {
      setCompletedSteps([...completedSteps, currentStep]);
    }
    setCurrentStep(step);
    setEditingLegFromSummary(null);
  };

  const goNext = () => {
    const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);
    if (currentIndex < WIZARD_STEPS.length - 1) {
      goToStep(WIZARD_STEPS[currentIndex + 1].key);
    }
  };

  const goBack = () => {
    const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);
    if (currentIndex > 0) {
      setCurrentStep(WIZARD_STEPS[currentIndex - 1].key);
    }
  };

  // ============================================
  // FORM UPDATE HANDLERS
  // ============================================

  const updateTraveler = (updates: Partial<TravelerInfo>) => {
    setFormData({
      ...formData,
      traveler: { ...formData.traveler, ...updates },
    });

    // Auto-detect Master/Chief Engineer
    if (updates.position) {
      const isMasterOrChief =
        updates.position.toLowerCase().includes('master') ||
        updates.position.toLowerCase().includes('chief engineer');
      setFormData((prev) => ({
        ...prev,
        traveler: {
          ...prev.traveler,
          ...updates,
          isMasterOrChiefEngineer: isMasterOrChief,
        },
      }));
    }
  };

  // ============================================
  // ITINERARY HANDLERS
  // ============================================

  const addLeg = () => {
    const newLeg: ItineraryLeg = {
      id: `leg-${Date.now()}`,
      from: { type: 'HOR', details: '' },
      to: { type: 'Airport', details: '' },
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      departureTimezone: DEFAULT_TIMEZONE,
      arrivalTimezone: DEFAULT_TIMEZONE,
      transport: { type: 'govt-ticket-flight' },
      reason: 'TDY_STATION',
      isFlight: true,
      isInternational: false,
    };

    // Copy previous leg's destination as this leg's origin
    if (formData.itinerary.length > 0) {
      const lastLeg = formData.itinerary[formData.itinerary.length - 1];
      newLeg.from = { ...lastLeg.to };
      newLeg.departureTimezone = lastLeg.arrivalTimezone;
      newLeg.arrivalTimezone = lastLeg.arrivalTimezone;

      // Smart defaults for "to" based on "from"
      if (lastLeg.to.type === 'Airport') {
        newLeg.to = { type: 'ContractHotel', details: '' };
      } else if (lastLeg.to.type === 'ContractHotel') {
        newLeg.to = { type: 'Ship', details: '' };
      } else if (lastLeg.to.type === 'Ship') {
        newLeg.to = { type: 'Airport', details: '' };
      }
    }

    setFormData({
      ...formData,
      itinerary: [...formData.itinerary, newLeg],
    });
    setEditingLegId(newLeg.id);
  };

  const addLegToStart = () => {
    const firstLeg = formData.itinerary[0];
    const newLeg: ItineraryLeg = {
      id: `leg-${Date.now()}`,
      from: { type: 'HOR', details: '' },
      to: firstLeg ? { ...firstLeg.from } : { type: 'Airport', details: '' },
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      departureTimezone: firstLeg ? firstLeg.departureTimezone : DEFAULT_TIMEZONE,
      arrivalTimezone: firstLeg ? firstLeg.departureTimezone : DEFAULT_TIMEZONE,
      transport: { type: 'govt-ticket-flight' },
      reason: firstLeg ? 'CATCH_FLIGHT' : 'TDY_STATION',
      isFlight: true,
      isInternational: false,
    };

    setFormData({
      ...formData,
      itinerary: [newLeg, ...formData.itinerary],
    });
    setEditingLegId(newLeg.id);
  };

  const addLegToEnd = () => {
    const lastLeg = formData.itinerary[formData.itinerary.length - 1];
    const newLeg: ItineraryLeg = {
      id: `leg-${Date.now()}`,
      from: lastLeg ? { ...lastLeg.to } : { type: 'HOR', details: '' },
      to: { ...formData.tripEnd },
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      departureTimezone: lastLeg ? lastLeg.arrivalTimezone : DEFAULT_TIMEZONE,
      arrivalTimezone: lastLeg ? lastLeg.arrivalTimezone : DEFAULT_TIMEZONE,
      transport: { type: 'govt-ticket-flight' },
      reason: 'FINAL_DESTINATION',
      isFlight: true,
      isInternational: false,
    };

    setFormData({
      ...formData,
      itinerary: [...formData.itinerary, newLeg],
    });
    setEditingLegId(newLeg.id);
  };

  const updateLeg = (legId: string, updates: Partial<ItineraryLeg>) => {
    setFormData({
      ...formData,
      itinerary: formData.itinerary.map((leg) =>
        leg.id === legId ? { ...leg, ...updates } : leg
      ),
    });
  };

  const insertLegAfter = (index: number) => {
    const prevLeg = formData.itinerary[index];
    const nextLeg = formData.itinerary[index + 1];
    const newLeg: ItineraryLeg = {
      id: `leg-${Date.now()}`,
      from: prevLeg ? { ...prevLeg.to } : { type: 'HOR', details: '' },
      to: nextLeg ? { ...nextLeg.from } : { type: 'Airport', details: '' },
      departureDate: '',
      departureTime: '',
      arrivalDate: '',
      arrivalTime: '',
      departureTimezone: prevLeg ? prevLeg.arrivalTimezone : DEFAULT_TIMEZONE,
      arrivalTimezone: nextLeg ? nextLeg.departureTimezone : DEFAULT_TIMEZONE,
      transport: { type: 'govt-ticket-flight' },
      reason: 'WAITING_TRANSPORT',
      isFlight: true,
      isInternational: false,
    };

    const nextItinerary = [...formData.itinerary];
    nextItinerary.splice(index + 1, 0, newLeg);
    setFormData({
      ...formData,
      itinerary: nextItinerary,
    });
    setEditingLegId(newLeg.id);
  };

  const legNumbersWhere = (matches: (leg: ItineraryLeg) => boolean) =>
    formData.itinerary.flatMap((leg, index) => (matches(leg) ? [index + 1] : []));

  const legsWithoutTimezone = legNumbersWhere(
    (leg) => !leg.departureTimezone || !leg.arrivalTimezone
  );

  /** "leg 2" or "legs 2, 3" */
  const formatLegList = (legNumbers: number[]) =>
    `${legNumbers.length === 1 ? 'leg' : 'legs'} ${legNumbers.join(', ')}`;

  const deleteLeg = (legId: string) => {
    setFormData({
      ...formData,
      itinerary: formData.itinerary.filter((leg) => leg.id !== legId),
    });
    if (editingLegId === legId) {
      setEditingLegId(null);
    }
  };

  const editLegFromSummary = (legId: string) => {
    setEditingLegFromSummary(legId);
    setEditingLegId(legId);
    setCurrentStep('itinerary');
  };

  // ============================================
  // EXPENSE HANDLERS
  // ============================================

  const addExpense = () => {
    const newExpense: AdditionalExpense = {
      id: `exp-${Date.now()}`,
      date: '',
      description: '',
      amount: 0,
      paidWithGTCC: false,
    };

    setFormData({
      ...formData,
      additionalExpenses: [...formData.additionalExpenses, newExpense],
    });
  };

  const updateExpense = (
    expId: string,
    updates: Partial<AdditionalExpense>
  ) => {
    setFormData({
      ...formData,
      additionalExpenses: formData.additionalExpenses.map((exp) =>
        exp.id === expId ? { ...exp, ...updates } : exp
      ),
    });
  };

  const deleteExpense = (expId: string) => {
    setFormData({
      ...formData,
      additionalExpenses: formData.additionalExpenses.filter(
        (exp) => exp.id !== expId
      ),
    });
  };

  const assignReceiptToLeg = (receiptId: string, legId: string | null) => {
    setFormData((prev) => ({
      ...prev,
      receipts: (prev.receipts ?? []).map((receipt) =>
        receipt.id === receiptId ? { ...receipt, linkedLegId: legId } : receipt
      ),
    }));
  };

  // The id ties an expense to its receipt, so a receipt can only be added once.
  const receiptExpenseId = (receiptId: string) => `exp-${receiptId}`;

  const isReceiptOnClaim = (receipt: ReceiptItem) =>
    formData.additionalExpenses.some((exp) => exp.id === receiptExpenseId(receipt.id));

  const addReceiptExpense = (receipt: ReceiptItem) => {
    setFormData((prev) => ({
      ...prev,
      additionalExpenses: [
        ...prev.additionalExpenses,
        {
          id: receiptExpenseId(receipt.id),
          date: receipt.date ?? '',
          description: receipt.vendor ?? '',
          amount: receipt.amount ?? 0,
          paidWithGTCC: false,
        },
      ],
    }));
  };

  // Also removes the expense made from it, so a wrong file can't leave a charge behind.
  const removeReceipt = (receiptId: string) => {
    setFormData((prev) => ({
      ...prev,
      receipts: (prev.receipts ?? []).filter((receipt) => receipt.id !== receiptId),
      additionalExpenses: prev.additionalExpenses.filter(
        (exp) => exp.id !== receiptExpenseId(receiptId)
      ),
    }));
  };

  // ============================================
  // PDF GENERATION
  // ============================================

  const handleDownload = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      await generateAndDownloadPDFs(formData);
    } catch (e) {
      console.error('Error generating PDFs:', e);
      setError(
        e instanceof FormFillError ? e.message : 'Failed to generate PDFs. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  // ============================================
  // RENDER STEP CONTENT
  // ============================================

  const renderStepContent = () => {
    switch (currentStep) {
      case 'intake':
        return renderIntakeStep();
      case 'overview':
        return renderOverviewStep();
      case 'itinerary':
        return renderItineraryStep();
      case 'expenses':
        return renderExpensesStep();
      case 'comptime':
        return renderCompTimeStep();
      case 'review':
        return renderReviewStep();
      default:
        return null;
    }
  };

  const isOcrBusy = Object.values(uploadStatus).some(
    (status) => status === 'uploading' || status === 'extracting'
  );

  // ============================================
  // STEP 1: OVERVIEW
  // ============================================

  const updateUploadStatus = (
    key: 'orders' | 'itinerary' | 'receipts',
    status: 'idle' | 'uploading' | 'extracting' | 'ready' | 'error',
    error?: string | null
  ) => {
    setUploadStatus((prev) => ({ ...prev, [key]: status }));
    if (error !== undefined) {
      setUploadErrors((prev) => ({ ...prev, [key]: error }));
    }
  };

  const extractAllOcrText = async (file: File) => {
    const form = new FormData();
    form.append('files', file);

    const response = await fetch('/api/ocr/process-travel-receipt', {
      method: 'POST',
      body: form,
    });

    const payload = await response.json();
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || 'OCR processing failed');
    }

    const results = (payload.results as {
      fileName: string;
      success: boolean;
      text: string;
      confidence: number;
      error?: string;
    }[]).filter((item) => item.success && item.text);

    if (results.length === 0) {
      throw new Error('We could not read this document. Try a clearer scan.');
    }

    const combinedText = results.map((item) => item.text).join('\n\n');
    const confidence = Math.round(
      results.reduce((sum, item) => sum + item.confidence, 0) / results.length
    );

    return { text: combinedText, confidence };
  };

  const applyOrdersExtraction = (rawText: string) => {
    const text = rawText.replace(/\r/g, '').trim();
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);

    const matchLineAfter = (labelRegex: RegExp): string | undefined => {
      const index = lines.findIndex((line) => labelRegex.test(line));
      if (index === -1) return undefined;
      const nextLine = lines[index + 1];
      return nextLine?.trim();
    };

    const findTokenAfter = (labelRegex: RegExp): string | undefined => {
      const index = lines.findIndex((line) => labelRegex.test(line));
      if (index === -1) return undefined;
      const candidates = lines.slice(index + 1, index + 3).filter(Boolean);
      for (const line of candidates) {
        const tokens = line.split(/\s+/).filter(Boolean);
        const token = tokens.find((value) => /^[A-Z0-9]{4,}$/.test(value));
        if (token) return token;
      }
      return undefined;
    };

    const orderNumber = findTokenAfter(/TRAVEL ORDER NUMBER/i);
    const gradeMatch = text.match(/GS-\s*(\d{1,2})/i);
    const purposeRaw = matchLineAfter(/TDY PURPOSE/i);
    const purpose = purposeRaw?.trim();

    const fromMatch = text.match(/FROM:\s*([^\n]+)/i);
    const toMatch = text.match(/TO:\s*([^\n]+)/i);

    const travelTypeMatch = text.match(/\b(CONUS|OCONUS)\b/i);
    const travelType = travelTypeMatch?.[1]?.toUpperCase() as
      | 'CONUS'
      | 'OCONUS'
      | undefined;

    setFormData((prev) => {
      const next = { ...prev };

      if (orderNumber) {
        next.authorizationNumber = orderNumber;
      }

      if (gradeMatch) {
        next.traveler = {
          ...next.traveler,
          grade: Number.parseInt(gradeMatch[1], 10),
        };
      }

      if (purpose && /TRAINING/i.test(purpose)) {
        next.purpose = 'Going to Training';
      }

      if (travelType) {
        next.travelType = travelType;
      }

      return next;
    });

    if (fromMatch?.[1] || toMatch?.[1]) {
      setProfileNotice((prev) => {
        const parts = [
          fromMatch?.[1] ? `Orders from: ${fromMatch[1].trim()}` : null,
          toMatch?.[1] ? `to: ${toMatch[1].trim()}` : null,
        ].filter(Boolean);
        if (parts.length === 0) return prev;
        const combined = parts.join(' ');
        return prev ? `${prev} · ${combined}` : combined;
      });
    }
  };

  const handleOrdersUpload = async (file: File | null) => {
    if (!file) return;
    updateUploadStatus('orders', 'uploading', null);
    setUploadFiles((prev) => ({ ...prev, orders: file.name }));
    try {
      updateUploadStatus('orders', 'extracting');
      const pdfText = await extractTextFromPdf(Buffer.from(await file.arrayBuffer()));
      const trimmedPdfText = pdfText.trim();
      if (trimmedPdfText) {
        applyOrdersExtraction(trimmedPdfText);
        updateUploadStatus('orders', 'ready');
        return;
      }

      const result = await extractAllOcrText(file);
      applyOrdersExtraction(result.text);
      updateUploadStatus('orders', 'ready');
    } catch (err) {
      // Orders hold names, DoD IDs and travel plans, so log only the error type.
      console.error('[Orders] Read failed:', err instanceof Error ? err.name : 'Unknown');
      updateUploadStatus(
        'orders',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
    }
  };

  const handleItineraryUpload = async (file: File | null) => {
    if (!file) return;
    updateUploadStatus('itinerary', 'uploading', null);
    setUploadFiles((prev) => ({ ...prev, itinerary: file.name }));

    try {
      updateUploadStatus('itinerary', 'extracting');
      const result = await extractAllOcrText(file);
      const parsed = parseItineraryFromOcrText(result.text, 0);

      if (parsed.legs.length > 0) {
        setFormData((prev) => ({
          ...prev,
          itinerary: parsed.legs,
        }));
      }

      updateUploadStatus('itinerary', 'ready');
    } catch (err) {
      updateUploadStatus(
        'itinerary',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
    }
  };

  const handleReceiptFilesUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    updateUploadStatus('receipts', 'uploading', null);
    try {
      updateUploadStatus('receipts', 'extracting');
      const parsedReceipts: ReceiptItem[] = [];
      const fileArray = Array.from(files);
      const now = Date.now();

      const existingReceipts = formData.receipts ?? [];
      const itinerarySnapshot = formData.itinerary;

      for (const [index, file] of fileArray.entries()) {
        const result = await extractAllOcrText(file);
        const parsed = parseReceiptText(result.text, index, result.confidence / 100);
        const receiptId = `receipt-${now}-${index}`;
        const duplicateMatch = [...existingReceipts, ...parsedReceipts].find(
          (existing) =>
            existing.vendor &&
            existing.amount !== undefined &&
            existing.date &&
            existing.vendor === parsed.merchant &&
            existing.amount === parsed.expenses[0]?.amount &&
            existing.date === parsed.expenses[0]?.date
        );

        const receiptDateRange = parsed.dateRange;
        const autoLinkedLeg = receiptDateRange
          ? itinerarySnapshot.find((leg) => {
              const startDate = leg.departureDate;
              if (!startDate) return false;
              return startDate >= receiptDateRange.start && startDate <= receiptDateRange.end;
            })
          : undefined;

        parsedReceipts.push({
          id: receiptId,
          fileName: file.name,
          vendor: parsed.merchant,
          amount: parsed.expenses[0]?.amount,
          currency: undefined,
          date: parsed.expenses[0]?.date,
          dateRange: parsed.dateRange,
          category: parsed.category,
          location: undefined,
          confidence: parsed.confidence,
          linkedLegId: autoLinkedLeg?.id ?? null,
          duplicateOf: duplicateMatch ? duplicateMatch.fileName : null,
          notes: parsed.notes,
        });
      }

      setFormData((prev) => ({
        ...prev,
        receipts: [...(prev.receipts ?? []), ...parsedReceipts],
      }));
      updateUploadStatus('receipts', 'ready');
    } catch (err) {
      updateUploadStatus(
        'receipts',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
    }
  };

  const formatReceiptCategory = (category?: ReceiptCategory) => {
    if (!category) return 'Uncategorized';
    return category
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  };

  const formatReceiptDateRange = (range?: { start: string; end: string }) => {
    if (!range) return null;
    const start = parseISO(range.start);
    const end = parseISO(range.end);
    if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf())) {
      return `${range.start}–${range.end}`;
    }
    const startLabel = start.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    const endLabel = end.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    return `${startLabel}–${endLabel}`;
  };

  const renderIntakeStep = () => (
    <div className="space-y-6">
      <SectionCard
        title="Start your travel claim"
        icon={<UploadCloud className="w-5 h-5 text-blue-600" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            onClick={() => setIntakeMode('ocr')}
            className={`text-left border rounded-2xl p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/40 ${
              intakeMode === 'ocr'
                ? 'border-blue-400 bg-blue-50/60'
                : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">Upload documents (faster)</p>
                <p className="text-sm text-gray-600 mt-1">
                  Orders, itinerary, and receipts pre-fill the trip skeleton.
                </p>
              </div>
            </div>
          </button>

          <button
            onClick={() => {
              setIntakeMode('manual');
              goToStep('overview');
            }}
            className={`text-left border rounded-2xl p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/40 ${
              intakeMode === 'manual'
                ? 'border-blue-400 bg-blue-50/60'
                : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">Enter manually</p>
                <p className="text-sm text-gray-600 mt-1">
                  Best if you already know all details.
                </p>
              </div>
            </div>
          </button>
        </div>

        {intakeMode === 'ocr' && (
          <div className="mt-6 space-y-5">
            <div className="border border-gray-200 rounded-xl p-5 bg-white">
              <h4 className="text-sm font-semibold text-gray-900">Confirm trip endpoints</h4>
              <p className="text-xs text-gray-500 mt-1">
                These two points anchor the trip skeleton. You can edit them later.
              </p>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Where did this trip start?
                  </label>
                  <Input
                    id="trip-start"
                    value={formData.tripStart.details}
                    onChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        tripStart: { ...prev.tripStart, details: v },
                      }))
                    }
                    placeholder="Home, ship, or port"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Where did this trip end?
                  </label>
                  <Input
                    id="trip-end"
                    value={formData.tripEnd.details}
                    onChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        tripEnd: { ...prev.tripEnd, details: v },
                      }))
                    }
                    placeholder="Final destination"
                  />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4">
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Orders (required)</p>
                    <p className="text-xs text-gray-500">PDF only</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf"
                      className="sr-only"
                      onChange={(e) => handleOrdersUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                {uploadErrors.orders && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.orders}</p>
                )}
                {uploadFiles.orders && (
                  <p className="mt-2 text-xs text-gray-600">Uploaded: {uploadFiles.orders}</p>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.orders}</p>
                {uploadStatus.orders === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('orders', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">E-Ticket / Itinerary (required)</p>
                    <p className="text-xs text-gray-500">PDF, JPG, PNG</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="sr-only"
                      onChange={(e) => handleItineraryUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                {uploadErrors.itinerary && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.itinerary}</p>
                )}
                {uploadFiles.itinerary && (
                  <p className="mt-2 text-xs text-gray-600">Uploaded: {uploadFiles.itinerary}</p>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.itinerary}</p>
                {uploadStatus.itinerary === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('itinerary', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Receipts (optional)</p>
                    <p className="text-xs text-gray-500">PDF, JPG, PNG, HEIC</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      multiple
                      className="sr-only"
                      // Lets a removed receipt be chosen again
                      onClick={(e) => {
                        e.currentTarget.value = '';
                      }}
                      onChange={(e) => handleReceiptFilesUpload(e.target.files)}
                    />
                  </label>
                </div>
                {uploadErrors.receipts && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.receipts}</p>
                )}
                {(formData.receipts ?? []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(formData.receipts ?? []).map((receipt) => (
                      <span
                        key={receipt.id}
                        className="inline-flex items-center gap-1 text-xs bg-white border border-gray-200 rounded-full px-2 py-0.5 text-gray-600"
                      >
                        {receipt.fileName}
                        {renderRemoveReceipt(receipt)}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.receipts}</p>
                {uploadStatus.receipts === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('receipts', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );

  const renderOverviewStep = () => (
    <div className="space-y-6">
      {profileNotice && (
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700">
          {profileNotice}
        </div>
      )}

      {/* Traveler Info */}
      <SectionCard
        title="Traveler Information"
        icon={<User className="w-5 h-5 text-violet-600" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="firstName"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              First Name *
            </label>
            <Input
              id="firstName"
              value={formData.traveler.firstName}
              onChange={(v) => updateTraveler({ firstName: v })}
              placeholder="John"
              required
            />
          </div>
          <div>
            <label
              htmlFor="middleInitial"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              MI
            </label>
            <Input
              id="middleInitial"
              value={formData.traveler.middleInitial}
              onChange={(v) =>
                updateTraveler({ middleInitial: v.slice(0, 1).toUpperCase() })
              }
              placeholder="A"
            />
          </div>
          <div>
            <label
              htmlFor="lastName"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Last Name *
            </label>
            <Input
              id="lastName"
              value={formData.traveler.lastName}
              onChange={(v) => updateTraveler({ lastName: v })}
              placeholder="Smith"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label
              htmlFor="position"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Position *
            </label>
            <Select
              id="position"
              value={formData.traveler.position}
              onChange={(v) => updateTraveler({ position: v })}
              options={positions.map((p) => ({ value: p, label: p }))}
              placeholder="Select position..."
            />
          </div>
          <div>
            <label
              htmlFor="grade"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              GS Grade *
            </label>
            <Select
              id="grade"
              value={formData.traveler.grade}
              onChange={(v) => updateTraveler({ grade: parseInt(v) })}
              options={Array.from({ length: 15 }, (_, i) => ({
                value: i + 1,
                label: `GS-${i + 1}`,
              }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label
              htmlFor="dodId"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              DoD ID Number *
            </label>
            <Input
              id="dodId"
              value={formData.traveler.dodId}
              onChange={(v) =>
                updateTraveler({ dodId: v.replace(/\D/g, '').slice(0, 10) })
              }
              placeholder="1234567890"
              required
            />
          </div>
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Email *
            </label>
            <Input
              id="email"
              type="email"
              value={formData.traveler.email}
              onChange={(v) => updateTraveler({ email: v })}
              placeholder="john.smith@navy.mil"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label
              htmlFor="phone"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Phone
            </label>
            <Input
              id="phone"
              type="tel"
              value={formData.traveler.phone}
              onChange={(v) => updateTraveler({ phone: v })}
              placeholder="(555) 123-4567"
            />
          </div>
          <div>
            <label
              htmlFor="workSchedule"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Normal Work Schedule
            </label>
            <Input
              id="workSchedule"
              value={formData.traveler.workSchedule}
              onChange={(v) => updateTraveler({ workSchedule: v })}
              placeholder="0800-1630"
            />
          </div>
        </div>
      </SectionCard>

      {/* Address */}
      <SectionCard
        title="Home Address"
        icon={<Home className="w-5 h-5 text-violet-600" />}
      >
        <div>
          <label
            htmlFor="street"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Street Address *
          </label>
          <Input
            id="street"
            value={formData.traveler.street}
            onChange={(v) => updateTraveler({ street: v })}
            placeholder="123 Ocean View Dr"
            required
          />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
          <div className="col-span-2">
            <label
              htmlFor="city"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              City *
            </label>
            <Input
              id="city"
              value={formData.traveler.city}
              onChange={(v) => updateTraveler({ city: v })}
              placeholder="Norfolk"
              required
            />
          </div>
          <div>
            <label
              htmlFor="state"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              State *
            </label>
            <Input
              id="state"
              value={formData.traveler.state}
              onChange={(v) =>
                updateTraveler({ state: v.toUpperCase().slice(0, 2) })
              }
              placeholder="VA"
              required
            />
          </div>
          <div>
            <label
              htmlFor="zip"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              ZIP *
            </label>
            <Input
              id="zip"
              value={formData.traveler.zip}
              onChange={(v) =>
                updateTraveler({ zip: v.replace(/\D/g, '').slice(0, 5) })
              }
              placeholder="23510"
              required
            />
          </div>
        </div>
      </SectionCard>

      {/* Trip Details */}
      <SectionCard
        title="Trip Details"
        icon={<Plane className="w-5 h-5 text-violet-600" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="purpose"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Purpose of Travel *
            </label>
            <Select
              id="purpose"
              value={formData.purpose}
              onChange={(v) => setFormData({ ...formData, purpose: v })}
              options={PURPOSE_OPTIONS.map((p) => ({ value: p, label: p }))}
              placeholder="Select purpose..."
            />
            {formData.purpose === 'Other' && (
              <Input
                id="customPurpose"
                value={formData.customPurpose || ''}
                onChange={(v) => setFormData({ ...formData, customPurpose: v })}
                placeholder="Describe purpose..."
                className="mt-2"
              />
            )}
          </div>
          <div>
            <label
              htmlFor="authNumber"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Travel Authorization Number
            </label>
            <Input
              id="authNumber"
              value={formData.authorizationNumber}
              onChange={(v) =>
                setFormData({ ...formData, authorizationNumber: v })
              }
              placeholder="N842-2024-12345"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Travel Type
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="travelType"
                  value="CONUS"
                  checked={formData.travelType === 'CONUS'}
                  onChange={() =>
                    setFormData({ ...formData, travelType: 'CONUS' })
                  }
                  className="w-4 h-4 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-sm text-gray-700">CONUS</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="travelType"
                  value="OCONUS"
                  checked={formData.travelType === 'OCONUS'}
                  onChange={() =>
                    setFormData({ ...formData, travelType: 'OCONUS' })
                  }
                  className="w-4 h-4 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-sm text-gray-700">OCONUS</span>
              </label>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Travel Orders Issued?
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="travelOrders"
                  value="yes"
                  checked={formData.travelOrdersIssued}
                  onChange={() =>
                    setFormData({ ...formData, travelOrdersIssued: true })
                  }
                  className="w-4 h-4 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-sm text-gray-700">Yes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="travelOrders"
                  value="no"
                  checked={!formData.travelOrdersIssued}
                  onChange={() =>
                    setFormData({ ...formData, travelOrdersIssued: false })
                  }
                  className="w-4 h-4 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-sm text-gray-700">No</span>
              </label>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.receivedAdvance}
              onChange={(e) =>
                setFormData({ ...formData, receivedAdvance: e.target.checked })
              }
              className="w-4 h-4 text-violet-600 rounded focus:ring-violet-500"
            />
            <span className="text-sm text-gray-700">
              I received a travel advance
            </span>
          </label>
          {formData.receivedAdvance && (
            <div className="mt-2 w-48">
              <label
                htmlFor="advanceAmount"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Advance Amount
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-gray-500">$</span>
                <Input
                  id="advanceAmount"
                  type="number"
                  value={formData.advanceAmount || ''}
                  onChange={(v) =>
                    setFormData({
                      ...formData,
                      advanceAmount: parseFloat(v) || 0,
                    })
                  }
                  className="pl-7"
                />
              </div>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );

  // ============================================
  // STEP 2: ITINERARY
  // ============================================

  const renderItineraryStep = () => (
    <div className="space-y-6">
      <SectionCard title="Trip Endpoints" icon={<MapPin className="w-5 h-5 text-violet-600" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Trip start
            </label>
            <Input
              id="trip-start-inline"
              value={formData.tripStart.details}
              onChange={(v) =>
                setFormData((prev) => ({
                  ...prev,
                  tripStart: { ...prev.tripStart, details: v },
                }))
              }
              placeholder="Home, ship, or port"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Trip end
            </label>
            <Input
              id="trip-end-inline"
              value={formData.tripEnd.details}
              onChange={(v) =>
                setFormData((prev) => ({
                  ...prev,
                  tripEnd: { ...prev.tripEnd, details: v },
                }))
              }
              placeholder="Final destination"
            />
          </div>
        </div>
      </SectionCard>

      <InfoBox type="info">
        <p>
          Build your travel itinerary leg by leg. Start from your Home of Record
          and add each segment of your journey.
        </p>
      </InfoBox>

      {formData.itinerary.some((leg) => leg.id.startsWith('leg-ocr-')) && (
        <InfoBox type="warning">
          <p>
            Check the time zones we filled in from your itinerary. They are set by state, and
            comp time depends on them.
            {legsWithoutTimezone.length > 0 &&
              ` We couldn't tell the time zone for ${formatLegList(legsWithoutTimezone)}, so please choose it.`}
          </p>
        </InfoBox>
      )}

      <button
        onClick={addLegToStart}
        className="w-full py-4 border-2 border-dashed border-violet-300 rounded-xl text-violet-600 hover:bg-violet-50 hover:border-violet-400 transition-all flex items-center justify-center gap-2"
      >
        <Plus className="w-5 h-5" />
        Add leg before (from {formData.tripStart.details || 'trip start'})
      </button>

      {formData.itinerary.length > 0 && (
        <button
          onClick={addLegToStart}
          className="w-full py-2 border border-dashed border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-all flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Add leg before{' '}
          {formData.itinerary[0].from.details ||
            getLocationLabel(formData.itinerary[0].from.type)}
        </button>
      )}

      {/* Existing Legs */}
      {formData.itinerary.map((leg, index) => (
        <div key={leg.id} className="space-y-3">
          <SectionCard
            className={editingLegId === leg.id ? 'ring-2 ring-violet-500' : ''}
          >
          {/* Leg Header */}
          <div
            className="flex items-center justify-between cursor-pointer"
            onClick={() =>
              setEditingLegId(editingLegId === leg.id ? null : leg.id)
            }
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center text-violet-600 font-semibold text-sm">
                {index + 1}
              </div>
              <div className="flex items-center gap-2 text-gray-900">
                {getLocationIcon(leg.from.type)}
                <span className="font-medium">
                  {leg.from.details || getLocationLabel(leg.from.type)}
                </span>
                <ArrowRight className="w-4 h-4 text-gray-400" />
                {getLocationIcon(leg.to.type)}
                <span className="font-medium">
                  {leg.to.details || getLocationLabel(leg.to.type)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {leg.departureDate && leg.departureTime && (
                <span className="text-sm text-gray-500">
                  {parseISO(leg.departureDate).toLocaleDateString()}{' '}
                  {leg.departureTime}
                </span>
              )}
              <ChevronDown
                className={`w-5 h-5 text-gray-400 transition-transform ${
                  editingLegId === leg.id ? 'rotate-180' : ''
                }`}
              />
            </div>
          </div>

          {/* Leg Edit Form */}
          {editingLegId === leg.id && (
            <div className="mt-6 pt-6 border-t border-gray-100 space-y-6">
              {/* From Location */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    From (Location Type)
                  </label>
                  <Select
                    id={`from-type-${leg.id}`}
                    value={leg.from.type}
                    onChange={(v) =>
                      updateLeg(leg.id, {
                        from: { ...leg.from, type: v as LocationType },
                      })
                    }
                    options={LOCATION_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    From (Details)
                  </label>
                  <Input
                    id={`from-details-${leg.id}`}
                    value={leg.from.details}
                    onChange={(v) =>
                      updateLeg(leg.id, {
                        from: { ...leg.from, details: v },
                      })
                    }
                    placeholder={getLocationPlaceholder(leg.from.type)}
                  />
                </div>
              </div>

              {/* To Location */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    To (Location Type)
                  </label>
                  <Select
                    id={`to-type-${leg.id}`}
                    value={leg.to.type}
                    onChange={(v) =>
                      updateLeg(leg.id, {
                        to: { ...leg.to, type: v as LocationType },
                      })
                    }
                    options={LOCATION_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    To (Details)
                  </label>
                  <Input
                    id={`to-details-${leg.id}`}
                    value={leg.to.details}
                    onChange={(v) =>
                      updateLeg(leg.id, {
                        to: { ...leg.to, details: v },
                      })
                    }
                    placeholder={getLocationPlaceholder(leg.to.type)}
                  />
                </div>
              </div>

              {/* Departure Date/Time */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-4 bg-gray-50 rounded-lg">
                  <h4 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-violet-600" />
                    Departure
                  </h4>
                  <DateTimePicker
                    dateValue={leg.departureDate}
                    timeValue={leg.departureTime}
                    timezoneValue={leg.departureTimezone}
                    onDateChange={(v) =>
                      updateLeg(leg.id, { departureDate: v })
                    }
                    onTimeChange={(v) =>
                      updateLeg(leg.id, { departureTime: v })
                    }
                    onTimezoneChange={(v) =>
                      updateLeg(leg.id, { departureTimezone: v })
                    }
                    dateLabel="Date"
                    timeLabel="Time"
                    id={`dep-${leg.id}`}
                  />
                </div>

                <div className="p-4 bg-gray-50 rounded-lg">
                  <h4 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-violet-600" />
                    Arrival
                  </h4>
                  <DateTimePicker
                    dateValue={leg.arrivalDate}
                    timeValue={leg.arrivalTime}
                    timezoneValue={leg.arrivalTimezone}
                    onDateChange={(v) => updateLeg(leg.id, { arrivalDate: v })}
                    onTimeChange={(v) => updateLeg(leg.id, { arrivalTime: v })}
                    onTimezoneChange={(v) =>
                      updateLeg(leg.id, { arrivalTimezone: v })
                    }
                    dateLabel="Date"
                    timeLabel="Time"
                    id={`arr-${leg.id}`}
                  />
                </div>
              </div>

              {/* Transport */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Mode of Transportation
                </label>
                <Select
                  id={`transport-${leg.id}`}
                  value={leg.transport.type}
                  onChange={(v) => {
                    const transportType = v as TransportType;
                    const isFlight = transportType === 'govt-ticket-flight' || 
                 transportType === 'commercial-flight-reimburse' || 
                 transportType === 'govt-aircraft';
                    updateLeg(leg.id, {
                      transport: { ...leg.transport, type: transportType },
                      isFlight,
                    });
                  }}
                  options={TRANSPORT_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                />

                {/* Transport-specific fields */}
                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Cost field for paid transport */}
                  {TRANSPORT_OPTIONS.find((o) => o.value === leg.transport.type)
                    ?.hasCost && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Cost ($)
                      </label>
                      <Input
                        id={`transport-cost-${leg.id}`}
                        type="number"
                        value={leg.transport.cost || ''}
                        onChange={(v) =>
                          updateLeg(leg.id, {
                            transport: {
                              ...leg.transport,
                              cost: parseFloat(v) || 0,
                            },
                          })
                        }
                        placeholder="0.00"
                        step="0.01"
                      />
                      <label className="flex items-center gap-2 mt-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={leg.transport.paidWithGTCC || false}
                          onChange={(e) =>
                            updateLeg(leg.id, {
                              transport: {
                                ...leg.transport,
                                paidWithGTCC: e.target.checked,
                              },
                            })
                          }
                          className="w-4 h-4 text-violet-600 rounded"
                        />
                        <span className="text-sm text-gray-600">
                          Paid with GTCC
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Miles field for POV */}
                  {TRANSPORT_OPTIONS.find((o) => o.value === leg.transport.type)
                    ?.hasMiles && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Miles Driven
                      </label>
                      <Input
                        id={`transport-miles-${leg.id}`}
                        type="number"
                        value={leg.transport.miles || ''}
                        onChange={(v) =>
                          updateLeg(leg.id, {
                            transport: {
                              ...leg.transport,
                              // The voucher's box holds 4 digits
                              miles: parseInt(v.slice(0, 4)) || 0,
                            },
                          })
                        }
                        placeholder="0"
                      />
                    </div>
                  )}

                  {/* Baggage for flights */}
                  {leg.isFlight && (
                    <div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={leg.transport.hasCheckedBags || false}
                          onChange={(e) =>
                            updateLeg(leg.id, {
                              transport: {
                                ...leg.transport,
                                hasCheckedBags: e.target.checked,
                              },
                            })
                          }
                          className="w-4 h-4 text-violet-600 rounded"
                        />
                        <span className="text-sm text-gray-600">
                          Had checked baggage
                        </span>
                      </label>

                      {leg.transport.hasCheckedBags && (
                        <div className="mt-2">
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Baggage Fee ($)
                          </label>
                          <Input
                            id={`baggage-cost-${leg.id}`}
                            type="number"
                            value={leg.transport.baggageCost || ''}
                            onChange={(v) =>
                              updateLeg(leg.id, {
                                transport: {
                                  ...leg.transport,
                                  baggageCost: parseFloat(v) || 0,
                                },
                              })
                            }
                            placeholder="0.00"
                            step="0.01"
                          />
                          <label className="flex items-center gap-2 mt-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={
                                leg.transport.baggagePaidWithGTCC || false
                              }
                              onChange={(e) =>
                                updateLeg(leg.id, {
                                  transport: {
                                    ...leg.transport,
                                    baggagePaidWithGTCC: e.target.checked,
                                  },
                                })
                              }
                              className="w-4 h-4 text-violet-600 rounded"
                            />
                            <span className="text-sm text-gray-600">
                              Baggage paid with GTCC
                            </span>
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* International flight checkbox */}
                {leg.isFlight && (
                  <label className="flex items-center gap-2 mt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={leg.isInternational || false}
                      onChange={(e) =>
                        updateLeg(leg.id, { isInternational: e.target.checked })
                      }
                      className="w-4 h-4 text-violet-600 rounded"
                    />
                    <span className="text-sm text-gray-600">
                      International flight
                    </span>
                  </label>
                )}
              </div>

             {/* Reason for Stop */}
<div>
  <label className="block text-sm font-medium text-gray-700 mb-1">
    Reason for Stop
  </label>
  <Select
    id={`reason-${leg.id}`}
    value={leg.reason}
    onChange={(v) => updateLeg(leg.id, { reason: v as StopReason })}
    options={STOP_REASON_OPTIONS.map((o) => ({
      value: o.value,
      label: o.label,
    }))}
  />
</div>

              {/* Extended Delay */}
              <div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={leg.hadExtendedDelay || false}
                    onChange={(e) =>
                      updateLeg(leg.id, { hadExtendedDelay: e.target.checked })
                    }
                    className="w-4 h-4 text-violet-600 rounded"
                  />
                  <span className="text-sm text-gray-600">
                    Had extended delay (13+ hours) requiring lodging
                  </span>
                </label>

                {leg.hadExtendedDelay && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Hotel Cost ($)
                      </label>
                      <Input
                        id={`delay-hotel-${leg.id}`}
                        type="number"
                        value={leg.delayHotelCost || ''}
                        onChange={(v) =>
                          updateLeg(leg.id, {
                            delayHotelCost: parseFloat(v) || 0,
                          })
                        }
                        placeholder="0.00"
                        step="0.01"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={leg.delayHotelPaidWithGTCC || false}
                          onChange={(e) =>
                            updateLeg(leg.id, {
                              delayHotelPaidWithGTCC: e.target.checked,
                            })
                          }
                          className="w-4 h-4 text-violet-600 rounded"
                        />
                        <span className="text-sm text-gray-600">
                          Paid with GTCC
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Delete Button */}
              <div className="flex justify-between items-center pt-4 border-t border-gray-100">
                <button
                  onClick={() => deleteLeg(leg.id)}
                  className="flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Leg
                </button>
                <button
                  onClick={() => setEditingLegId(null)}
                  className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                >
                  Done Editing
                </button>
              </div>
            </div>
          )}
          </SectionCard>
          {index < formData.itinerary.length - 1 && (
            <button
              onClick={() => insertLegAfter(index)}
              className="w-full py-2 border border-dashed border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add leg before{' '}
              {formData.itinerary[index + 1].from.details ||
                getLocationLabel(formData.itinerary[index + 1].from.type)}
            </button>
          )}
          {index === formData.itinerary.length - 1 && (
            <button
              onClick={addLeg}
              className="w-full py-2 border border-dashed border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add leg after{' '}
              {formData.itinerary[formData.itinerary.length - 1].to.details ||
                getLocationLabel(
                  formData.itinerary[formData.itinerary.length - 1].to.type
                )}
            </button>
          )}
        </div>
      ))}

      {/* Add leg after endpoint */}
      <button
        onClick={addLegToEnd}
        className="w-full py-4 border-2 border-dashed border-violet-300 rounded-xl text-violet-600 hover:bg-violet-50 hover:border-violet-400 transition-all flex items-center justify-center gap-2"
      >
        <Plus className="w-5 h-5" />
        Add leg after (to {formData.tripEnd.details || 'trip end'})
      </button>

      {/* Return from summary edit */}
      {editingLegFromSummary && (
        <div className="flex justify-end">
          <button
            onClick={() => {
              setEditingLegFromSummary(null);
              setEditingLegId(null);
              setCurrentStep('review');
            }}
            className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            Return to Summary
          </button>
        </div>
      )}
    </div>
  );

  // ============================================
  // STEP 3: EXPENSES
  // ============================================

  const renderExpenseRows = (expenses: AdditionalExpense[]) => (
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

  const renderRemoveReceipt = (receipt: ReceiptItem) => {
    const label = `Remove ${receipt.fileName}${
      isReceiptOnClaim(receipt) ? ' and its expense' : ''
    }`;
    return (
      <button
        type="button"
        onClick={() => removeReceipt(receipt.id)}
        aria-label={label}
        title={label}
        className="text-red-600 hover:bg-red-50 p-1 rounded transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    );
  };

  const renderReceiptActions = (receipt: ReceiptItem) => {
    const onClaim = isReceiptOnClaim(receipt);
    // A fare on the itinerary and its receipt are the same cost, so claiming both
    // would ask to be paid twice.
    const sameAmount =
      !onClaim &&
      getClaimExpenses(formData).some((expense) => expense.amount === receipt.amount);

    return (
      <div className="mt-2 w-full text-xs">
        <div className="flex items-center gap-3">
          {onClaim ? (
            <span className="inline-flex items-center gap-1 text-green-700">
              <Check className="w-3.5 h-3.5" />
              Added to expenses
            </span>
          ) : (
            <button
              type="button"
              onClick={() => addReceiptExpense(receipt)}
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to expenses
            </button>
          )}
          {renderRemoveReceipt(receipt)}
        </div>
        {sameAmount && (
          <p className="mt-1 text-amber-700">
            Your claim already has an expense for ${receipt.amount?.toFixed(2)}. Check that this
            isn&apos;t the same one.
          </p>
        )}
      </div>
    );
  };

  const renderExpensesStep = () => {
    const gtccTotal = calculateGtccTotal(formData);
    const itineraryExpenses = getItineraryExpenses(formData);
    // Deleting a leg or uploading a new itinerary leaves its receipts pointing at a
    // leg that is gone. Show them as unassigned so they don't disappear.
    const unassignedReceipts = (formData.receipts ?? []).filter(
      (receipt) => !formData.itinerary.some((leg) => leg.id === receipt.linkedLegId)
    );

    return (
      <div className="space-y-6">
        <InfoBox type="info">
          Add any additional reimbursable expenses not already captured in your
          itinerary (per diem is handled separately).
        </InfoBox>

        {/* GTCC Summary */}
        {gtccTotal > 0 && (
          <SectionCard
            title="GTCC Split Disbursement"
            icon={<DollarSign className="w-5 h-5 text-violet-600" />}
          >
            <div className="flex items-center justify-between">
              <p className="text-gray-600">
                Total GTCC charges to be reimbursed directly:
              </p>
              <p className="text-2xl font-bold text-violet-600">
                ${gtccTotal.toFixed(2)}
              </p>
            </div>
          </SectionCard>
        )}

        {itineraryExpenses.length > 0 && (
          <SectionCard
            title="From Your Itinerary"
            icon={<Plane className="w-5 h-5 text-violet-600" />}
          >
            <p className="text-sm text-gray-600 mb-2">
              These are already on your claim. To change one, edit its leg on the Itinerary step.
            </p>
            {renderExpenseRows(itineraryExpenses)}
          </SectionCard>
        )}

        {/* Additional Expenses */}
        <SectionCard
          title="Additional Expenses"
          icon={<DollarSign className="w-5 h-5 text-violet-600" />}
        >
          {formData.additionalExpenses.length === 0 ? (
            <p className="text-gray-500 text-center py-4">
              No additional expenses added yet.
            </p>
          ) : (
            <div className="space-y-4">
              {formData.additionalExpenses.map((expense, index) => (
                <div key={expense.id} className="p-4 bg-gray-50 rounded-lg">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={expense.date}
                        onChange={(e) =>
                          updateExpense(expense.id, { date: e.target.value })
                        }
                        className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Description
                      </label>
                      <Input
                        id={`exp-desc-${expense.id}`}
                        value={expense.description}
                        onChange={(v) =>
                          updateExpense(expense.id, { description: v })
                        }
                        placeholder="Parking, tolls, etc."
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Amount ($)
                      </label>
                      <Input
                        id={`exp-amt-${expense.id}`}
                        type="number"
                        value={expense.amount || ''}
                        onChange={(v) =>
                          updateExpense(expense.id, {
                            amount: parseFloat(v) || 0,
                          })
                        }
                        placeholder="0.00"
                        step="0.01"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expense.paidWithGTCC}
                        onChange={(e) =>
                          updateExpense(expense.id, {
                            paidWithGTCC: e.target.checked,
                          })
                        }
                        className="w-4 h-4 text-violet-600 rounded"
                      />
                      <span className="text-sm text-gray-600">
                        Paid with GTCC
                      </span>
                    </label>
                    <button
                      onClick={() => deleteExpense(expense.id)}
                      className="text-red-600 hover:bg-red-50 p-2 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {expense.amount > 75 && (
                    <InfoBox type="warning">
                      Expenses over $75 require a receipt.
                    </InfoBox>
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            onClick={addExpense}
            className="mt-4 w-full py-3 border-2 border-dashed border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 hover:border-gray-400 transition-all flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </SectionCard>

        <SectionCard
          title="Receipts"
          icon={<FileText className="w-5 h-5 text-violet-600" />}
        >
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              Upload receipts, then add the ones you are claiming to your expenses. Check the amount after adding.
            </p>
            <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
              Add receipts
              <input
                type="file"
                accept="application/pdf,image/*"
                multiple
                className="sr-only"
                // Lets a removed receipt be chosen again
                onClick={(e) => {
                  e.currentTarget.value = '';
                }}
                onChange={(e) => handleReceiptFilesUpload(e.target.files)}
              />
            </label>
          </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-gray-100 rounded-xl p-4">
            <p className="text-sm font-semibold text-gray-900">Unassigned receipts</p>
            <div className="mt-3 space-y-3">
                {unassignedReceipts.map((receipt) => (
                    <div
                      key={receipt.id}
                      className={`rounded-lg border p-3 text-sm ${
                        receipt.confidence < 0.75
                          ? 'border-amber-300 bg-amber-50'
                          : 'border-gray-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-gray-900">
                            {receipt.vendor || receipt.fileName}
                          </p>
                          <p className="text-xs text-gray-500">
                            {receipt.date || 'Date unknown'}
                            {receipt.amount
                              ? ` • ${receipt.currency ? `${receipt.currency} ` : '$'}${receipt.amount.toFixed(2)}`
                              : ''}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            {formatReceiptCategory(receipt.category)}
                            {receipt.dateRange
                              ? ` • ${formatReceiptDateRange(receipt.dateRange)}`
                              : ''}
                          </p>
                        </div>
                        <Select
                          id={`assign-${receipt.id}`}
                          value=""
                          onChange={(v) => assignReceiptToLeg(receipt.id, v || null)}
                          options={formData.itinerary.map((leg) => ({
                            value: leg.id,
                            label: `${leg.from.details || getLocationLabel(leg.from.type)} → ${
                              leg.to.details || getLocationLabel(leg.to.type)
                            }`,
                          }))}
                          placeholder="Assign"
                          className="max-w-[180px]"
                        />
                      </div>
                      {receipt.duplicateOf && (
                        <p className="mt-2 text-xs text-amber-700">
                          Possible duplicate of {receipt.duplicateOf}
                        </p>
                      )}
                      {receipt.confidence < 0.75 && (
                        <p className="mt-2 text-xs text-amber-700">
                          AI wasn't sure — please confirm.
                        </p>
                      )}
                      {renderReceiptActions(receipt)}
                    </div>
                  ))}
                {unassignedReceipts.length === 0 && (
                  <p className="text-sm text-gray-500">No unassigned receipts.</p>
                )}
              </div>
            </div>

            <div className="border border-gray-100 rounded-xl p-4">
              <p className="text-sm font-semibold text-gray-900">Receipts by leg</p>
              <div className="mt-3 space-y-3">
                {formData.itinerary.map((leg) => {
                  const linkedReceipts = (formData.receipts ?? []).filter(
                    (receipt) => receipt.linkedLegId === leg.id
                  );
                  return (
                    <div key={`receipt-leg-${leg.id}`} className="rounded-lg border border-gray-200 p-3">
                      <p className="text-sm font-medium text-gray-900">
                        {leg.from.details || getLocationLabel(leg.from.type)} →{' '}
                        {leg.to.details || getLocationLabel(leg.to.type)}
                      </p>
                      <div className="mt-2 space-y-2">
                        {linkedReceipts.length === 0 ? (
                          <p className="text-xs text-gray-500">No receipts assigned.</p>
                        ) : (
                          linkedReceipts.map((receipt) => (
                            <div
                              key={receipt.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span>
                                  {receipt.vendor || receipt.fileName}
                                  {receipt.amount
                                    ? ` • ${receipt.currency ? `${receipt.currency} ` : '$'}${receipt.amount.toFixed(2)}`
                                    : ''}
                                </span>
                                <span className="text-xs text-gray-400">
                                  {formatReceiptCategory(receipt.category)}
                                  {receipt.dateRange
                                    ? ` • ${formatReceiptDateRange(receipt.dateRange)}`
                                    : ''}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => assignReceiptToLeg(receipt.id, null)}
                                className="text-blue-600 hover:text-blue-700"
                              >
                                Unassign
                              </button>
                              {renderReceiptActions(receipt)}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </SectionCard>
      </div>
    );
  };

  // ============================================
  // STEP 4: COMP TIME
  // ============================================

  /** Without this, a missing time or a wrong time zone would quietly lower the comp time */
  const renderUncountedLegs = () => {
    const uncounted = legNumbersWhere((leg) => calculateTotalTravelTime(leg) === 0);
    if (uncounted.length === 0) return null;
    return (
      <InfoBox type="warning">
        No comp time is counted for {formatLegList(uncounted)}. On the Itinerary step, check that
        the dates, times and time zones are filled in, and that you arrive after you depart.
      </InfoBox>
    );
  };

  const renderCompTimeStep = () => {
    if (formData.itinerary.length === 0) {
      return (
        <InfoBox type="warning">
          Add itinerary legs first to calculate comp time.
        </InfoBox>
      );
    }

    const { calculations, waits, totals } = calculateAllCompTime(
      formData.itinerary,
      formData.traveler
    );
    const placeName = (place: ItineraryLeg['to']) => place.details || getLocationLabel(place.type);

    // One row per leg, with the wait before it when there is one
    const breakdown = formData.itinerary.flatMap((leg, index) => {
      const wait = waits[index];
      const legRow = {
        key: leg.id,
        badge: <>{index + 1}</>,
        title: `${placeName(leg.from)} → ${placeName(leg.to)}`,
        calc: calculations[index],
      };
      if (!wait) return [legRow];
      const waitRow = {
        key: `wait-${leg.id}`,
        badge: <Clock className="w-4 h-4" />,
        title: `Wait at ${placeName(formData.itinerary[index - 1].to)}`,
        calc: wait,
      };
      return [waitRow, legRow];
    });
    const stays = formData.itinerary.slice(0, -1).filter((leg) => !isWaitingStop(leg));

    return (
      <div className="space-y-6">
        {renderUncountedLegs()}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-sm text-gray-500">Total Travel</p>
            <p className="text-2xl font-bold text-gray-900">
              {formatHoursDisplay(totals.actualTravelTime)}
            </p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-sm text-gray-500">Duty Hours</p>
            <p className="text-2xl font-bold text-gray-500">
              {formatHoursDisplay(totals.dutyHours)}
            </p>
            <p className="text-xs text-gray-400">Not creditable</p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-sm text-gray-500">Non-Duty Hours</p>
            <p className="text-2xl font-bold text-violet-600">
              {formatHoursDisplay(totals.nonDutyHours)}
            </p>
          </div>
          <div className="bg-gradient-to-br from-violet-500 to-purple-600 rounded-xl p-4 text-white shadow-lg">
            <p className="text-sm text-violet-100">Comp Time Earned</p>
            <p className="text-2xl font-bold">
              {formatHoursDisplay(totals.compTimeRequested)}
            </p>
          </div>
        </div>

        {/* Per-Leg Breakdown */}
        <SectionCard
          title="Breakdown by Leg"
          icon={<Clock className="w-5 h-5 text-violet-600" />}
        >
          <div className="space-y-4">
            {breakdown.map(({ key, badge, title, calc }) => (
                <div key={key} className="p-4 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center text-sm font-medium">
                      {badge}
                    </span>
                    <span className="font-medium text-gray-900">{title}</span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
                    <div>
                      <p className="text-gray-500">Travel Time</p>
                      <p className="font-semibold">
                        {formatHoursDisplay(calc.actualTravelTime)}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Duty Hours</p>
                      <p className="font-semibold text-gray-400">
                        {formatHoursDisplay(calc.dutyHours)}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Non-Duty</p>
                      <p className="font-semibold">
                        {formatHoursDisplay(calc.nonDutyHours)}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Deductions</p>
                      <p className="font-semibold text-red-500">
                        -{formatHoursDisplay(calc.nonCreditableTime)}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Comp Time</p>
                      <p className="font-semibold text-violet-600">
                        {formatHoursDisplay(calc.compTimeRequested)}
                      </p>
                    </div>
                  </div>
                </div>
            ))}
            {stays.map((leg) => (
              <p key={`stay-${leg.id}`} className="text-sm text-gray-600">
                Time at {placeName(leg.to)} isn&apos;t counted as a wait, because the reason for
                that stop is &quot;
                {STOP_REASON_OPTIONS.find((o) => o.value === leg.reason)?.label}&quot;.
              </p>
            ))}
          </div>
        </SectionCard>

        {/* Rules Reference */}
        <SectionCard
          title="Comp Time Rules (MSC HR Advisory 2014-1)"
          icon={<Info className="w-5 h-5 text-violet-600" />}
        >
          <div className="text-sm text-gray-600 space-y-2">
            <p>
              • <strong>Creditable time:</strong> Travel outside normal duty
              hours (0800-1630). Duty hours are the same on weekends and
              holidays.
            </p>
            <p>
              • <strong>Time zone:</strong> The first departure&apos;s time zone
              is used for the whole trip.
            </p>
            <p>
              • <strong>Waiting time:</strong> Counts up to 2 hours before a
              domestic flight, 3 hours before an international flight, or 1 hour
              before a train or bus.
            </p>
            <p>
              • <strong>Meal deduction:</strong> 30 minutes per 6 hours of
              travel, counted on each leg separately.
            </p>
            <p>
              • <strong>Masters/Chief Engineers:</strong> Deduct 1 hour per
              travel day, however many legs that day has.
            </p>
            <p>
              • <strong>Leave:</strong> Travel to a leave stop doesn&apos;t earn
              comp time.
            </p>
            <p>
              • <strong>Rounding:</strong> Each leg and wait is rounded down to
              6 minutes (0.1 hour).
            </p>
          </div>
        </SectionCard>
      </div>
    );
  };

  // ============================================
  // STEP 5: REVIEW
  // ============================================

  const renderReviewStep = () => {
    const { totals } =
      formData.itinerary.length > 0
        ? calculateAllCompTime(formData.itinerary, formData.traveler)
        : { totals: { compTimeRequested: 0 } };
    const gtccTotal = calculateGtccTotal(formData);
    const claimExpenses = getClaimExpenses(formData);
    const unclaimedReceipts = (formData.receipts ?? []).filter(
      (receipt) => !isReceiptOnClaim(receipt)
    ).length;

    return (
      <div className="space-y-6">
        {/* Traveler Summary */}
        <SectionCard
          title="Traveler Information"
          icon={<User className="w-5 h-5 text-violet-600" />}
        >
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-gray-500">Name</p>
              <p className="font-medium">
                {formData.traveler.firstName} {formData.traveler.middleInitial}{' '}
                {formData.traveler.lastName}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Position</p>
              <p className="font-medium">{formData.traveler.position}</p>
            </div>
            <div>
              <p className="text-gray-500">Grade</p>
              <p className="font-medium">GS-{formData.traveler.grade}</p>
            </div>
            <div>
              <p className="text-gray-500">DoD ID</p>
              <p className="font-medium">{formData.traveler.dodId}</p>
            </div>
            <div>
              <p className="text-gray-500">Email</p>
              <p className="font-medium">{formData.traveler.email}</p>
            </div>
            <div>
              <p className="text-gray-500">Phone</p>
              <p className="font-medium">
                {formData.traveler.phone || 'Not provided'}
              </p>
            </div>
          </div>
        </SectionCard>

        {/* Trip Summary */}
        <SectionCard
          title="Trip Details"
          icon={<Plane className="w-5 h-5 text-violet-600" />}
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-gray-500">Purpose</p>
              <p className="font-medium">
                {formData.purpose === 'Other'
                  ? formData.customPurpose
                  : formData.purpose}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Authorization #</p>
              <p className="font-medium">
                {formData.authorizationNumber || 'N/A'}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Travel Type</p>
              <p className="font-medium">{formData.travelType}</p>
            </div>
            <div>
              <p className="text-gray-500">GTCC Split</p>
              <p className="font-medium">${gtccTotal.toFixed(2)}</p>
            </div>
          </div>
        </SectionCard>

        {/* Itinerary Summary with Edit Buttons */}
        <SectionCard
          title="Itinerary"
          icon={<MapPin className="w-5 h-5 text-violet-600" />}
        >
          {formData.itinerary.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No legs added.</p>
          ) : (
            <div className="space-y-3">
              {formData.itinerary.map((leg, index) => (
                <div
                  key={leg.id}
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center font-semibold text-sm">
                      {index + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2 font-medium text-gray-900">
                        {getLocationIcon(leg.from.type)}
                        <span>
                          {leg.from.details || getLocationLabel(leg.from.type)}
                        </span>
                        <ArrowRight className="w-4 h-4 text-gray-400" />
                        {getLocationIcon(leg.to.type)}
                        <span>
                          {leg.to.details || getLocationLabel(leg.to.type)}
                        </span>
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        {leg.departureDate && leg.departureTime && (
                          <>
                            {parseISO(leg.departureDate).toLocaleDateString()}{' '}
                            {leg.departureTime}
                            {' → '}
                          </>
                        )}
                        {leg.arrivalDate && leg.arrivalTime && (
                          <>
                            {parseISO(leg.arrivalDate).toLocaleDateString()}{' '}
                            {leg.arrivalTime}
                          </>
                        )}
                        <span className="mx-2">•</span>
                        {
                          TRANSPORT_OPTIONS.find(
                            (o) => o.value === leg.transport.type
                          )?.label
                        }
                        <span className="mx-2">•</span>
                        {
                          STOP_REASON_OPTIONS.find(
                            (o) => o.value === leg.reason
                          )?.label
                        }
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => editLegFromSummary(leg.id)}
                    className="flex items-center gap-1 px-3 py-1.5 text-violet-600 hover:bg-violet-100 rounded-lg transition-colors text-sm"
                  >
                    <Edit3 className="w-4 h-4" />
                    Edit
                  </button>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* Expenses Summary */}
        <SectionCard
          title="Expenses"
          icon={<DollarSign className="w-5 h-5 text-violet-600" />}
        >
          {claimExpenses.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No expenses added.</p>
          ) : (
            renderExpenseRows(claimExpenses)
          )}
          {unclaimedReceipts > 0 && (
            <div className="mt-4">
              <InfoBox type="warning">
                {unclaimedReceipts === 1
                  ? '1 uploaded receipt is not on this claim.'
                  : `${unclaimedReceipts} uploaded receipts are not on this claim.`}{' '}
                To claim a cost that isn&apos;t listed above, go back to the Expenses step and add it.
              </InfoBox>
            </div>
          )}
        </SectionCard>

        {/* Comp Time Summary */}
        <SectionCard
          title="Comp Time Summary"
          icon={<Clock className="w-5 h-5 text-violet-600" />}
        >
          {renderUncountedLegs()}
          <div className="flex items-center justify-between">
            <p className="text-gray-600">Total Comp Time to be Requested:</p>
            <p className="text-3xl font-bold text-violet-600">
              {formatHoursDisplay(totals.compTimeRequested)}
            </p>
          </div>
        </SectionCard>

        {/* Action Buttons */}
        <div className="flex flex-col items-center gap-4 pt-4">
          {error && <InfoBox type="warning">{error}</InfoBox>}

          <div className="flex gap-3">
            <button
              onClick={handleDownload}
              disabled={isGenerating}
              className="px-8 py-4 bg-gradient-to-r from-violet-600 to-purple-600 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl hover:from-violet-700 hover:to-purple-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-3"
            >
              {isGenerating ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Generating PDFs...
                </>
              ) : (
                <>
                  <FileText className="w-5 h-5" />
                  Download Forms
                </>
              )}
            </button>
            <SaveToAccount
              storageFolder="travel_claim"
              formLabel="Travel Claim"
              generatePdf={() => generateTravelClaimPackage(formData)}
            />
          </div>

          <p className="text-sm text-gray-500 text-center">
            {totals.compTimeRequested > 0
              ? 'Both forms will be downloaded to your device.'
              : "Only the DD 1351-2 will be downloaded. There is no comp time to request, so you don't need the comp time form."}
            <br />
            Submit to MSC Travel (N842) with required receipts.
          </p>
        </div>
      </div>
    );
  };

  // ============================================
  // MAIN RENDER
  // ============================================

  const foundDraft = draft.found.browser ?? draft.found.account;
  // Set when the browser and the account hold different drafts
  const otherDraft = draft.found.browser && draft.found.account;

  const formatSavedAt = (savedAt: string) =>
    new Date(savedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

  const renderDraftNotice = () =>
    draft.notice && <InfoBox type="warning">{DRAFT_NOTICE_TEXT[draft.notice]}</InfoBox>;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-gray-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 via-blue-700 to-blue-800 text-white">
        <div className="max-w-5xl mx-auto px-4 py-8">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-white/20 rounded-xl flex items-center justify-center">
              <Plane className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold">
                Travel Claim Generator
              </h1>
              <p className="text-violet-100">
                DD 1351-2 & Comp Time for Travel Forms
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {foundDraft ? (
          <SectionCard
            title={otherDraft ? 'You have two unfinished travel claims' : 'You have an unfinished travel claim'}
            icon={<FileText className="w-5 h-5 text-violet-600" />}
          >
            {draft.notice && <div className="mb-4">{renderDraftNotice()}</div>}
            {otherDraft ? (
              <>
                <p className="text-gray-600">
                  Choose which one to keep. The other one will be replaced, and you can&apos;t undo
                  this.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    onClick={() => draft.resume(otherDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Keep the one in your account ({formatSavedAt(otherDraft.savedAt)})
                  </button>
                  <button
                    onClick={() => draft.resume(foundDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Keep the one in this browser ({formatSavedAt(foundDraft.savedAt)})
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-gray-600">
                  It was saved {draft.found.account ? 'to your account' : 'in this browser'} on{' '}
                  {formatSavedAt(foundDraft.savedAt)}. To start a new claim, delete this draft first.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    onClick={() => draft.resume(foundDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Resume draft
                  </button>
                  <button
                    onClick={draft.discard}
                    className="px-6 py-2 text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    Delete draft
                  </button>
                </div>
              </>
            )}
          </SectionCard>
        ) : (
          // Nothing can be typed until we know there is no draft to resume
          <div inert={draft.checking}>
          <StepIndicator
            currentStep={currentStep}
            completedSteps={completedSteps}
            onStepClick={goToStep}
          />

          {draft.notice && <div className="mb-6">{renderDraftNotice()}</div>}
          {draft.resumed && !formData.traveler.dodId && (
            <div className="mb-6">
              <InfoBox type="warning">
                For your privacy, your DoD ID isn&apos;t saved with your draft. Enter it again on the
                Trip Info step before you download your forms.
              </InfoBox>
            </div>
          )}

          <div onChange={draft.markEdited}>{renderStepContent()}</div>

        {/* Navigation Buttons */}
        {!editingLegFromSummary && (
            <div className="flex justify-between mt-8">
               <button
                 onClick={goBack}
                 disabled={currentStep === 'intake'}
                 className="px-6 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
               >
                ← Back
              </button>

              {currentStep !== 'review' && (
                <button
                  onClick={goNext}
                  disabled={currentStep === 'intake' && isOcrBusy}
                  className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next Step
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {draft.hasEdited && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-gray-500">
              <span role="status">
                {DRAFT_STATUS_TEXT[draft.status]}
              </span>
              <button onClick={draft.discard} className="text-red-600 hover:text-red-700 underline">
                Delete draft
              </button>
            </div>
          )}
          </div>
        )}
      </div>
    </div>
  );
}
