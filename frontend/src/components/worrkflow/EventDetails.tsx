import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { GitHubEvent } from '@/lib/socket-client';

interface EventDetailsProps {
    activeEvent: GitHubEvent;
}

// Define types for the data structure
interface GitHubIssueData {
    number: number;
    title: string;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubPRData {
    number: number;
    title: string;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubReleaseData {
    tag_name: string;
    name: string;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubEventData {
    action?: string;
    issue?: GitHubIssueData;
    pull_request?: GitHubPRData;
    release?: GitHubReleaseData;
    [key: string]: string | number | boolean | object | null | undefined;
}

export const EventDetails = ({ activeEvent }: EventDetailsProps) => {
    const { event, data, repository, timestamp } = activeEvent as GitHubEvent & { data: GitHubEventData };

    // Type guard to check if data has issue property
    const hasIssue = (data: GitHubEventData): data is GitHubEventData & { issue: GitHubIssueData } => {
        return data && typeof data === 'object' && 'issue' in data && data.issue !== null;
    };

    // Type guard to check if data has pull_request property
    const hasPullRequest = (data: GitHubEventData): data is GitHubEventData & { pull_request: GitHubPRData } => {
        return data && typeof data === 'object' && 'pull_request' in data && data.pull_request !== null;
    };

    // Type guard to check if data has release property
    const hasRelease = (data: GitHubEventData): data is GitHubEventData & { release: GitHubReleaseData } => {
        return data && typeof data === 'object' && 'release' in data && data.release !== null;
    };

    return (
        <Card className="border border-border shadow-sm">
            <CardHeader className="bg-muted/50">
                <CardTitle className="text-lg">{event} Event</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 pt-4">
                <p className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Repository:</span>
                    <span>{repository}</span>
                </p>
                <p className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Timestamp:</span>
                    <span>{new Date(timestamp).toLocaleString()}</span>
                </p>
                <p className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Action:</span>
                    <span>{data.action || 'N/A'}</span>
                </p>
                {hasIssue(data) && (
                    <>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">Issue #:</span>
                            <span>{data.issue.number}</span>
                        </p>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">Title:</span>
                            <span>{data.issue.title}</span>
                        </p>
                        {/* Add more fields if needed, like body, labels, etc. */}
                    </>
                )}
                {hasPullRequest(data) && (
                    <>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">PR #:</span>
                            <span>{data.pull_request.number}</span>
                        </p>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">Title:</span>
                            <span>{data.pull_request.title}</span>
                        </p>
                        {/* Add more fields if needed */}
                    </>
                )}
                {hasRelease(data) && (
                    <>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">Tag:</span>
                            <span>{data.release.tag_name}</span>
                        </p>
                        <p className="flex justify-between">
                            <span className="font-medium text-muted-foreground">Name:</span>
                            <span>{data.release.name}</span>
                        </p>
                        {/* Add more fields if needed */}
                    </>
                )}
            </CardContent>
        </Card>
    );
};