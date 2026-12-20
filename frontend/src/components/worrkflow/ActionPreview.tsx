import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import { useGitHubIssues } from '@/hooks/use-github-issues';
import { useGitHubPullRequests } from '@/hooks/use-pull-requests';
import { useGitHubReleases } from '@/hooks/use-github-releases';
import { getOctokit, useGitHubAccess } from '@/hooks/use-github';
import { useSupabaseAuth } from '@/hooks/use-supabase-auth';
import { GitHubAccess } from '@/components/GitHubAccess';
import { WorkflowSchema, WorkflowNode } from './types';
import { GitHubEvent } from '@/lib/socket-client';
import { Plus, X } from 'lucide-react';

interface GitHubUser {
    login: string;
    id: number;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubIssueData {
    number: number;
    user?: GitHubUser;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubPRData {
    number: number;
    user?: GitHubUser;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubReleaseData {
    id: number;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface GitHubEventData {
    issue?: GitHubIssueData;
    pull_request?: GitHubPRData;
    release?: GitHubReleaseData;
    [key: string]: string | number | boolean | object | null | undefined;
}

interface TypedGitHubEvent extends GitHubEvent {
    data: GitHubEventData;
}

interface ActionPreviewProps {
    node: WorkflowNode;
    activeEvent: TypedGitHubEvent;
    repositoryFullName: string;
    isWorkflowRunning: boolean;
    currentWorkflow: WorkflowSchema | null;
    isProcessing?: boolean;
    isCompleted?: boolean;
}

export const ActionPreview = ({
    node,
    activeEvent,
    repositoryFullName,
    isWorkflowRunning,
    currentWorkflow,
    isProcessing = false,
    isCompleted = false,
}: ActionPreviewProps) => {
    const { toast } = useToast();
    const { user } = useSupabaseAuth();
    const revision = useGitHubAccess(user?.id);
    const [head, setHead] = useState('');
    const [base, setBase] = useState('');
    const [loading, setLoading] = useState(false);
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [comment, setComment] = useState('');
    const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
    const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
    const [labels, setLabels] = useState<string[]>([]);
    const [collaborators, setCollaborators] = useState<string[]>([]);
    const [owner, repo] = repositoryFullName.split('/');

    // New state for label creation
    const [showCreateLabel, setShowCreateLabel] = useState(false);
    const [newLabelName, setNewLabelName] = useState('');
    const [newLabelColor, setNewLabelColor] = useState('#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'));
    const [newLabelDescription, setNewLabelDescription] = useState('');
    const [creatingLabel, setCreatingLabel] = useState(false);

    const { createIssue, commentOnIssue, assignIssue, labelIssue, updateIssue, closeIssue } = useGitHubIssues(owner, repo);
    const { createPullRequest, commentOnPullRequest, addLabelToPullRequest, addReviewToPullRequest, mergePullRequest, closePullRequest, requestReviewers } = useGitHubPullRequests(owner, repo);
    const { createRelease, updateRelease, deleteRelease } = useGitHubReleases(owner, repo);

    const getTemplateId = (): string | null => {
        if (node.data.templateId) return node.data.templateId;
        if (node.data.label) {
            const label = node.data.label.toLowerCase().replace(/\s+/g, '-');
            return label;
        }
        return null;
    };

    const templateId = getTemplateId();

    useEffect(() => {
        setLabels([]);
        setCollaborators([]);
        setSelectedLabels([]);
        setSelectedAssignees([]);
        if (!revision || !templateId) return;
        const controller = new AbortController();
        const request = { signal: controller.signal };
        async function fetchData() {
            const github = await getOctokit();
            if (templateId.includes('label')) {
                const entries = await github.paginate(github.rest.issues.listLabelsForRepo, { owner, repo, request, per_page: 100 });
                if (!controller.signal.aborted) setLabels(entries.map(label => label.name));
            }
            if (templateId.includes('assign') || templateId.includes('reviewer')) {
                const users = await github.paginate(github.rest.repos.listCollaborators, { owner, repo, request, per_page: 100 });
                if (!controller.signal.aborted) setCollaborators(users.map(user => user.login));
            }
        }
        fetchData().catch(() => {
            if (!controller.signal.aborted) toast({ variant: 'destructive', title: 'Cannot load repository details', description: 'Check GitHub token permissions.' });
        });
        return () => controller.abort();
    }, [revision, templateId, owner, repo, toast]);

    const handleCreateLabel = async () => {
        if (!newLabelName || !newLabelName.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Label name is required' });
            return;
        }

        setCreatingLabel(true);
        try {
            const github = await getOctokit();

            const colorWithoutHash = newLabelColor.replace('#', '');
            const labelName = newLabelName.trim();

            await github.rest.issues.createLabel({
                owner,
                repo,
                name: labelName,
                color: colorWithoutHash,
                description: newLabelDescription.trim() || undefined,
            });

            toast({ title: 'Success', description: `Label "${labelName}" created successfully` });

            setLabels(previous => [...previous, labelName]);
            // Auto-select the newly created label
            setSelectedLabels([...selectedLabels, labelName]);

            // Reset form
            setNewLabelName('');
            setNewLabelColor('#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'));
            setNewLabelDescription('');
            setShowCreateLabel(false);
        } catch {
            toast({ variant: 'destructive', title: 'Could not create label', description: 'Check the label name and token permissions.' });
        } finally {
            setCreatingLabel(false);
        }
    };

    const handleSubmit = async () => {
        if (!templateId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Action type not identified' });
            return;
        }

        if (!revision || loading) return;
        if (!window.confirm(`Run "${node.data.label}" on ${repositoryFullName}? This can change GitHub.`)) return;
        setLoading(true);
        try {
            const isIssueEvent = activeEvent.data?.issue !== undefined;
            const isPREvent = activeEvent.data?.pull_request !== undefined;
            const isReleaseEvent = activeEvent.data?.release !== undefined;
            const issueNumber = activeEvent.data?.issue?.number;
            const prNumber = activeEvent.data?.pull_request?.number;
            const releaseId = activeEvent.data?.release?.id;

            switch (templateId) {
                // Issue actions
                case 'create-issue':
                case 'add-issue': {
                    const newIssue = await createIssue(title, body, selectedLabels.length > 0 ? selectedLabels : undefined);
                    toast({ title: 'Success', description: `Issue #${newIssue.number} created` });
                    break;
                }
                case 'update-issue': {
                    if (isIssueEvent && issueNumber) {
                        await updateIssue(issueNumber, { title, body });
                        toast({ title: 'Success', description: `Issue #${issueNumber} updated` });
                    }
                    break;
                }
                case 'close-issue': {
                    if (isIssueEvent && issueNumber) {
                        await closeIssue(issueNumber);
                        toast({ title: 'Success', description: `Issue #${issueNumber} closed` });
                    }
                    break;
                }
                case 'add-issue-comment':
                case 'add-comment':
                case 'comment': {
                    if (isIssueEvent && issueNumber) {
                        await commentOnIssue(issueNumber, comment);
                        toast({ title: 'Success', description: `Comment added to issue #${issueNumber}` });
                    }
                    break;
                }
                case 'add-issue-label':
                case 'add-label':
                case 'label': {
                    if (!isIssueEvent || !issueNumber) {
                        toast({ variant: 'destructive', title: 'Error', description: 'No issue found to add labels to' });
                        break;
                    }
                    if (selectedLabels.length === 0) {
                        toast({ variant: 'destructive', title: 'Error', description: 'Please select at least one label' });
                        break;
                    }
                    await labelIssue(issueNumber, selectedLabels);
                    toast({ title: 'Success', description: `Labels added to issue #${issueNumber}` });
                    break;
                }
                case 'assign-issue':
                case 'assign': {
                    if (isIssueEvent && issueNumber) {
                        await assignIssue(issueNumber, selectedAssignees);
                        toast({ title: 'Success', description: `Assignees added to issue #${issueNumber}` });
                    }
                    break;
                }

                // PR actions
                case 'create-pr':
                case 'create-pull-request': {
                    const newPR = await createPullRequest(title, body, head.trim(), base.trim());
                    toast({ title: 'Success', description: `PR #${newPR.number} created` });
                    break;
                }
                case 'update-pr':
                case 'update-pull-request': {
                    if (isPREvent && prNumber) {
                        await updateIssue(prNumber, { title, body });
                        toast({ title: 'Success', description: `PR #${prNumber} updated` });
                    }
                    break;
                }
                case 'merge-pr':
                case 'merge-pull-request': {
                    if (isPREvent && prNumber) {
                        await mergePullRequest(prNumber);
                        toast({ title: 'Success', description: `PR #${prNumber} merged` });
                    }
                    break;
                }
                case 'close-pr':
                case 'close-pull-request': {
                    if (isPREvent && prNumber) {
                        await closePullRequest(prNumber);
                        toast({ title: 'Success', description: `PR #${prNumber} closed` });
                    }
                    break;
                }
                case 'add-pr-comment': {
                    if (isPREvent && prNumber) {
                        await commentOnPullRequest(prNumber, comment);
                        toast({ title: 'Success', description: `Comment added to PR #${prNumber}` });
                    }
                    break;
                }
                case 'add-pr-reviewer':
                case 'request-reviewer': {
                    if (!isPREvent || !prNumber) {
                        toast({ variant: 'destructive', title: 'Error', description: 'No pull request found to add reviewers to' });
                        break;
                    }
                    if (selectedAssignees.length === 0) {
                        toast({ variant: 'destructive', title: 'Error', description: 'Please select at least one reviewer' });
                        break;
                    }

                    // Get PR author to check if user is trying to add themselves
                    const prAuthor = activeEvent.data?.pull_request?.user?.login;
                    const hasAuthor = selectedAssignees.includes(prAuthor || '');

                    if (hasAuthor && selectedAssignees.length === 1) {
                        toast({
                            variant: 'destructive',
                            title: 'Error',
                            description: 'You cannot request a review from the PR author. Please select a different reviewer.'
                        });
                        break;
                    }

                    try {
                        await requestReviewers(prNumber, selectedAssignees);
                        toast({ title: 'Success', description: `Reviewers requested for PR #${prNumber}` });
                    } catch (error: unknown) {
                        if ((error as Error).message.includes('PR author')) {
                            toast({
                                variant: 'destructive',
                                title: 'Error',
                                description: (error as Error).message
                            });
                        } else {
                            throw error; // Re-throw to be caught by outer catch
                        }
                    }
                    break;
                }
                case 'approve-pr':
                case 'approve': {
                    if (isPREvent && prNumber) {
                        await addReviewToPullRequest(prNumber, comment, 'APPROVE');
                        toast({ title: 'Success', description: `PR #${prNumber} approved` });
                    }
                    break;
                }
                case 'add-pr-label': {
                    if (!isPREvent || !prNumber) {
                        toast({ variant: 'destructive', title: 'Error', description: 'No pull request found to add labels to' });
                        break;
                    }
                    if (selectedLabels.length === 0) {
                        toast({ variant: 'destructive', title: 'Error', description: 'Please select at least one label' });
                        break;
                    }
                    await addLabelToPullRequest(prNumber, selectedLabels);
                    toast({ title: 'Success', description: `Labels added to PR #${prNumber}` });
                    break;
                }

                // Release actions
                case 'create-release': {
                    const newRelease = await createRelease(title, title, body);
                    toast({ title: 'Success', description: `Release ${newRelease.tag_name} created` });
                    break;
                }
                case 'update-release': {
                    if (isReleaseEvent && releaseId) {
                        await updateRelease(releaseId, { name: title, body, tag_name: title });
                        toast({ title: 'Success', description: `Release updated` });
                    }
                    break;
                }
                case 'delete-release': {
                    if (isReleaseEvent && releaseId) {
                        await deleteRelease(releaseId);
                        toast({ title: 'Success', description: `Release deleted` });
                    }
                    break;
                }

                default:
                    toast({ title: 'Action Preview', description: `Would execute: ${node.data.label}` });
            }

            setTitle('');
            setBody('');
            setComment('');
            setSelectedLabels([]);
            setSelectedAssignees([]);
        } catch {
            toast({ variant: 'destructive', title: 'GitHub action could not be confirmed', description: 'Check the repository and permissions before trying again.' });
        } finally {
            setLoading(false);
        }
    };

    const removeLabel = (labelToRemove: string) => {
        setSelectedLabels(selectedLabels.filter(l => l !== labelToRemove));
    };

    const availableReviewers = useMemo(() => {
        if (!templateId?.includes('reviewer')) return collaborators;

        const prAuthor = activeEvent.data?.pull_request?.user?.login;
        if (!prAuthor) return collaborators;

        return collaborators.filter(collab => collab !== prAuthor);
    }, [collaborators, templateId, activeEvent]);

    const renderForm = () => {
        if (!templateId) {
            return (
                <div className="text-sm text-muted-foreground">
                    <p className="mb-2">Action: <strong>{node.data.label}</strong></p>
                    <p className="text-xs">This node has no action template.</p>
                    <Button onClick={handleSubmit} disabled={loading} className="mt-4 w-full">
                        {loading ? 'Processing...' : 'Run on GitHub'}
                    </Button>
                </div>
            );
        }

        const createsPR = ['create-pr', 'create-pull-request'].includes(templateId);
        const needsTitleBody = ['create-issue', 'add-issue', 'update-issue', 'create-pr', 'create-pull-request', 'update-pr', 'update-pull-request', 'create-release', 'update-release'].some(t => templateId.includes(t)); const needsComment = ['comment', 'approve'].some(t => templateId.includes(t));
        const needsLabels = templateId.includes('label');
        const needsAssignees = templateId.includes('assign') || templateId.includes('reviewer');

        return (
            <div className="space-y-4">
                {createsPR && (
                    <div className="space-y-2">
                        <Label>Head branch<Input value={head} onChange={event => setHead(event.target.value)} /></Label>
                        <Label>Base branch<Input value={base} onChange={event => setBase(event.target.value)} /></Label>
                    </div>
                )}
                {needsTitleBody && (
                    <>
                        <div className="space-y-1">
                            <Label htmlFor="title">Title / Tag / Name</Label>
                            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter title or tag" />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="body">Body / Description</Label>
                            <Textarea id="body" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Enter body or description" />
                        </div>
                    </>
                )}
                {needsComment && (
                    <div className="space-y-1">
                        <Label htmlFor="comment">Comment</Label>
                        <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Enter comment" />
                    </div>
                )}
                {needsLabels && (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <Label>Labels</Label>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setShowCreateLabel(!showCreateLabel)}
                                className="h-7 text-xs"
                            >
                                <Plus className="h-3 w-3 mr-1" />
                                Create Label
                            </Button>
                        </div>

                        {showCreateLabel && (
                            <Card className="p-3 space-y-3 border-dashed">
                                <div className="space-y-1">
                                    <Label htmlFor="newLabelName" className="text-xs">Label Name *</Label>
                                    <Input
                                        id="newLabelName"
                                        value={newLabelName}
                                        onChange={(e) => setNewLabelName(e.target.value)}
                                        placeholder="e.g., bug, enhancement"
                                        className="h-8 text-sm"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="newLabelColor" className="text-xs">Color</Label>
                                    <div className="flex gap-2">
                                        <Input
                                            id="newLabelColor"
                                            type="color"
                                            value={newLabelColor}
                                            onChange={(e) => setNewLabelColor(e.target.value)}
                                            className="h-8 w-16 p-1"
                                        />
                                        <Input
                                            value={newLabelColor}
                                            onChange={(e) => setNewLabelColor(e.target.value)}
                                            placeholder="#000000"
                                            className="h-8 text-sm flex-1"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="newLabelDescription" className="text-xs">Description (Optional)</Label>
                                    <Input
                                        id="newLabelDescription"
                                        value={newLabelDescription}
                                        onChange={(e) => setNewLabelDescription(e.target.value)}
                                        placeholder="Brief description"
                                        className="h-8 text-sm"
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            handleCreateLabel();
                                        }}
                                        disabled={creatingLabel || !newLabelName.trim()}
                                        className="flex-1 h-8"
                                    >
                                        {creatingLabel ? 'Creating...' : 'Create & Add'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setShowCreateLabel(false);
                                            setNewLabelName('');
                                            setNewLabelDescription('');
                                        }}
                                        className="h-8"
                                    >
                                        Cancel
                                    </Button>
                                </div>
                            </Card>
                        )}

                        {labels.length > 0 ? (
                            <Select onValueChange={(value) => {
                                if (!selectedLabels.includes(value)) {
                                    setSelectedLabels([...selectedLabels, value]);
                                }
                            }}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select labels" />
                                </SelectTrigger>
                                <SelectContent>
                                    {labels.map((label) => (
                                        <SelectItem key={label} value={label}>
                                            {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <div className="text-sm text-muted-foreground p-2 border border-dashed rounded">
                                No labels found. Create one above to get started.
                            </div>
                        )}

                        {selectedLabels.length > 0 && (
                            <div className="flex flex-wrap gap-2 p-2 border rounded">
                                {selectedLabels.map((label) => (
                                    <div
                                        key={label}
                                        className="flex items-center gap-1 bg-primary/10 text-primary px-2 py-1 rounded text-xs"
                                    >
                                        <span>{label}</span>
                                        <button
                                            type="button"
                                            onClick={() => removeLabel(label)}
                                            className="hover:bg-primary/20 rounded-full p-0.5"
                                        >
                                            <X className="h-3 w-3" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {needsAssignees && (
                    <div className="space-y-1">
                        <Label>Assignees / Reviewers</Label>
                        {templateId?.includes('reviewer') && availableReviewers.length === 0 ? (
                            <div className="text-sm text-muted-foreground p-2 border border-dashed rounded">
                                No reviewers available (PR author cannot review their own PR)
                            </div>
                        ) : (
                            <Select onValueChange={(value) => setSelectedAssignees([value])}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select users" />
                                </SelectTrigger>
                                <SelectContent>
                                    {(templateId?.includes('reviewer') ? availableReviewers : collaborators).length > 0 ? (
                                        (templateId?.includes('reviewer') ? availableReviewers : collaborators).map((user) => (
                                            <SelectItem key={user} value={user}>
                                                {user}
                                            </SelectItem>
                                        ))
                                    ) : (
                                        <SelectItem value="loading" disabled>
                                            No Collaborators Found
                                        </SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        )}
                        {templateId?.includes('reviewer') && activeEvent.data?.pull_request?.user?.login && (
                            <p className="text-xs text-muted-foreground mt-1">
                                Note: PR author ({activeEvent.data.pull_request.user.login}) cannot be added as a reviewer
                            </p>
                        )}
                    </div>
                )}
                <Button onClick={handleSubmit} disabled={loading || (createsPR && (!head.trim() || !base.trim() || head.trim() === base.trim()))} className="w-full">
                    {loading ? 'Processing...' : 'Run on GitHub'}
                </Button>
            </div>
        );
    };

    return (
        <Card className={`border border-border shadow-sm ${isProcessing ? 'ring-2 ring-yellow-500 animate-pulse' : ''} ${isCompleted ? 'ring-2 ring-green-500' : ''}`}>
            <CardHeader className="bg-muted/50">
                <CardTitle className="text-md flex items-center justify-between flex-wrap gap-2">
                    <span>{node.data.label}</span>
                    <div className="flex gap-2">
                        {isProcessing && (
                            <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-1 rounded">
                                Processing...
                            </span>
                        )}
                        {isCompleted && (
                            <span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded">
                                Completed
                            </span>
                        )}
                    </div>
                </CardTitle>
                {node.data.description && (
                    <p className="text-sm text-muted-foreground">{node.data.description}</p>
                )}
            </CardHeader>
            <CardContent className="pt-4">
                {user && <GitHubAccess userId={user.id} />}
                {revision > 0 && <div className="mt-4">{renderForm()}</div>}
            </CardContent>
        </Card>
    );
};