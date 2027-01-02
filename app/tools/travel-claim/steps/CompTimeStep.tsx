/** Step 5: comp time worked out from the itinerary */

import { Clock, Info } from 'lucide-react';
import { TravelClaimForm, ItineraryLeg, STOP_REASON_OPTIONS, getLocationLabel } from '../types';
import { calculateAllCompTime, formatHoursDisplay, isWaitingStop } from '../comp-time-utils';
import { SectionCard, InfoBox, UncountedLegsWarning } from '../wizard-ui';

export function CompTimeStep({ formData }: { formData: TravelClaimForm }) {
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
      <UncountedLegsWarning itinerary={formData.itinerary} />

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
          <p className="text-xs text-gray-500">Not creditable</p>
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
                    <p className="font-semibold text-gray-500">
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
                    <p className="font-semibold text-red-600">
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
}
