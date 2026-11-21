import { NextResponse } from 'next/server';
import { INITIAL_CAMPUS_FACILITIES, INITIAL_FACILITY_BOOKINGS } from '@/lib/admin-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      facilities: INITIAL_CAMPUS_FACILITIES,
      bookings: INITIAL_FACILITY_BOOKINGS,
      totalFacilities: INITIAL_CAMPUS_FACILITIES.length,
      totalBookings: INITIAL_FACILITY_BOOKINGS.length,
    },
  });
}

/**
 * MOD-10: Facility booking and maintenance status handler
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, facilityCode, requestedBy, department, purpose, eventDate, timeSlot, bookingId, status } = body;

    if (action === 'BOOK' || (!action && facilityCode && purpose)) {
      if (!facilityCode || !requestedBy || !purpose) {
        return NextResponse.json(
          { success: false, message: 'facilityCode, requestedBy, and purpose are mandatory.' },
          { status: 400 }
        );
      }

      const randNum = Math.floor(100 + Math.random() * 900);
      const facility = INITIAL_CAMPUS_FACILITIES.find((f) => f.facilityCode === facilityCode);

      const newBooking = {
        id: `bk-${Date.now()}`,
        bookingCode: `BKG-2026-${randNum}`,
        facilityCode,
        facilityName: facility?.facilityName || 'Campus Venue',
        requestedBy,
        department: department || 'Academic Operations',
        purpose,
        eventDate: eventDate || new Date().toISOString().split('T')[0],
        timeSlot: timeSlot || '10:00 AM - 12:00 PM',
        status: 'PENDING_APPROVAL',
      };

      return NextResponse.json({
        success: true,
        message: `Facility reservation request ${newBooking.bookingCode} registered.`,
        data: newBooking,
      });
    }

    if (action === 'UPDATE_BOOKING_STATUS') {
      if (!bookingId || !status) {
        return NextResponse.json(
          { success: false, message: 'bookingId and status are mandatory.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Facility booking ${bookingId} updated to ${status}.`,
        data: {
          bookingId,
          status,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (action === 'UPDATE_FACILITY_STATUS') {
      if (!facilityCode || !status) {
        return NextResponse.json(
          { success: false, message: 'facilityCode and status are mandatory.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Facility ${facilityCode} operational status updated to ${status}.`,
        data: {
          facilityCode,
          status,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Supported: BOOK, UPDATE_BOOKING_STATUS, UPDATE_FACILITY_STATUS.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing facility request.' },
      { status: 500 }
    );
  }
}
