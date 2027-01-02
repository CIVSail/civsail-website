/** Step 3: each leg of the trip */

import {
  MapPin,
  ChevronDown,
  Plus,
  Trash2,
  Check,
  Calendar,
  ArrowRight,
} from 'lucide-react';
import { parseISO } from 'date-fns';
import {
  ItineraryLeg,
  LocationType,
  TransportType,
  StopReason,
  LOCATION_OPTIONS,
  TRANSPORT_OPTIONS,
  STOP_REASON_OPTIONS,
  getLocationLabel,
  getLocationPlaceholder,
} from '../types';
import {
  SectionCard,
  Select,
  Input,
  InfoBox,
  getLocationIcon,
  DateTimePicker,
  legNumbersWhere,
  formatLegList,
  ClaimStepProps,
} from '../wizard-ui';

/** Starting time zone for the first leg. MSC's main office is in Norfolk. */
const DEFAULT_TIMEZONE = 'America/New_York';

export function ItineraryStep({
  formData,
  setFormData,
  editingLegId,
  setEditingLegId,
  editingFromSummary,
  onReturnToSummary,
}: ClaimStepProps & {
  editingLegId: string | null;
  setEditingLegId: (legId: string | null) => void;
  /** Opened from the Review step to fix one leg */
  editingFromSummary: boolean;
  onReturnToSummary: () => void;
}) {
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
      from: { ...formData.tripStart },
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

  const legsWithoutTimezone = legNumbersWhere(
    formData.itinerary,
    (leg) => !leg.departureTimezone || !leg.arrivalTimezone
  );

  const deleteLeg = (legId: string) => {
    setFormData({
      ...formData,
      itinerary: formData.itinerary.filter((leg) => leg.id !== legId),
    });
    if (editingLegId === legId) {
      setEditingLegId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard title="Trip Endpoints" icon={<MapPin className="w-5 h-5 text-violet-600" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="trip-start" className="block text-sm font-medium text-gray-700 mb-1">
              Trip start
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
            <label htmlFor="trip-end" className="block text-sm font-medium text-gray-700 mb-1">
              Trip end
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
          <button
            type="button"
            aria-expanded={editingLegId === leg.id}
            className="w-full flex flex-wrap sm:flex-nowrap items-center gap-2 text-left"
            onClick={() =>
              setEditingLegId(editingLegId === leg.id ? null : leg.id)
            }
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 shrink-0 rounded-full bg-violet-100 flex items-center justify-center text-violet-600 font-semibold text-sm">
                {index + 1}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-gray-900">
                <div className="flex items-center gap-2">
                  {getLocationIcon(leg.from.type)}
                  <span className="font-medium">
                    {leg.from.details || getLocationLabel(leg.from.type)}
                  </span>
                  <ArrowRight className="w-4 h-4 text-gray-400" />
                </div>
                <div className="flex items-center gap-2">
                  {getLocationIcon(leg.to.type)}
                  <span className="font-medium">
                    {leg.to.details || getLocationLabel(leg.to.type)}
                  </span>
                </div>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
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
          </button>

          {/* Leg Edit Form */}
          {editingLegId === leg.id && (
            <div className="mt-6 pt-6 border-t border-gray-100 space-y-6">
              {/* From Location */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`from-type-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                  <label htmlFor={`from-details-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                  <label htmlFor={`to-type-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                  <label htmlFor={`to-details-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                <div role="group" aria-label="Departure" className="p-4 bg-gray-50 rounded-lg">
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

                <div role="group" aria-label="Arrival" className="p-4 bg-gray-50 rounded-lg">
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
                <label htmlFor={`transport-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                      <label htmlFor={`transport-cost-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                      <label htmlFor={`transport-miles-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                          <label htmlFor={`baggage-cost-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
  <label htmlFor={`reason-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
                      <label htmlFor={`delay-hotel-${leg.id}`} className="block text-sm font-medium text-gray-700 mb-1">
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
      {editingFromSummary && (
        <div className="flex justify-end">
          <button
            onClick={onReturnToSummary}
            className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            Return to Summary
          </button>
        </div>
      )}
    </div>
  );
}
