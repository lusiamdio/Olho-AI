export interface ZoomMeetingDetails {
    meetingId: string;
    passcode?: string;
    joinUrl: string;
}

/**
 * Parses a Zoom join URL to extract the meeting ID cleanly in the browser.
 */
export function parseZoomLink(url: string): ZoomMeetingDetails | null {
    try {
        const urlObj = new URL(url.trim());
        if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') {
            return null;
        }
        const host = urlObj.hostname.toLowerCase();
        if (host !== 'zoom.us' && !host.endsWith('.zoom.us')) {
            return null;
        }
        const pathSegments = urlObj.pathname.split('/');
        const meetingIdIndex = pathSegments.findIndex((seg) => seg === 'j' || seg === 'join');

        if (meetingIdIndex !== -1 && pathSegments[meetingIdIndex + 1]) {
            const meetingId = pathSegments[meetingIdIndex + 1];
            const passcode = urlObj.searchParams.get('pwd') || undefined;
            return { meetingId, passcode, joinUrl: urlObj.toString() };
        }
        return null;
    } catch {
        return null;
    }
}

