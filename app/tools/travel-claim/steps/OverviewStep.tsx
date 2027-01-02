/** Step 2: traveler and trip details */

import { Plane, User, Home } from 'lucide-react';
import { TravelerInfo, PURPOSE_OPTIONS } from '../types';
import { SectionCard, Select, Input, ClaimStepProps } from '../wizard-ui';

export function OverviewStep({
  formData,
  setFormData,
  profileNotice,
  positions,
}: ClaimStepProps & {
  profileNotice: string | null;
  positions: string[];
}) {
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

  return (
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
              <>
                <label htmlFor="customPurpose" className="sr-only">
                  Describe the purpose
                </label>
                <Input
                  id="customPurpose"
                  value={formData.customPurpose || ''}
                  onChange={(v) => setFormData({ ...formData, customPurpose: v })}
                  placeholder="Describe purpose..."
                  className="mt-2"
                />
              </>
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
              placeholder="A1B2C3"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <p id="travelType-label" className="text-sm font-medium text-gray-700 mb-2">
              Travel Type
            </p>
            <div role="radiogroup" aria-labelledby="travelType-label" className="flex gap-4">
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
            <p id="travelOrders-label" className="text-sm font-medium text-gray-700 mb-2">
              Travel Orders Issued?
            </p>
            <div role="radiogroup" aria-labelledby="travelOrders-label" className="flex gap-4">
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
            {!formData.travelOrdersIssued && (
              <div className="mt-3">
                <label
                  htmlFor="transportationExplanation"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  What transportation was authorized?
                </label>
                <Input
                  id="transportationExplanation"
                  value={formData.transportationExplanation || ''}
                  // More than this doesn't fit in the box on the form
                  onChange={(v) =>
                    setFormData({ ...formData, transportationExplanation: v.slice(0, 120) })
                  }
                  placeholder="Rode contract bus from Norfolk to Freehold"
                />
                <p className="mt-1 text-xs text-gray-500">
                  This goes on the comp time form. Up to 120 characters.
                </p>
              </div>
            )}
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
}
