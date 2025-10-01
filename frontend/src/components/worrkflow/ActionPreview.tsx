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
import { Octokit } from '@octokit/rest';
import { useSupabaseAuth } from '@/hooks/use-supabase-auth';
import { createClient } from '@supabase/supabase-js';
import { WorkflowSchema, WorkflowNode } from './types';
import { GitHubEvent } from '@/lib/socket-client';
import { Plus, X } from 'lucide-react';
import { supabase } from '@/lib/supabase-client';
import { decryptToken } from '@/lib/crypto';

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

interface UserInputData {
    title?: string;
    body?: string;
    comment?: string;
    selectedLabels?: string[];
    selectedAssignees?: string[];
    [key: string]: string | string[] | undefined;
}

interface ActionPreviewProps {
    node: WorkflowNode;
    activeEvent: TypedGitHubEvent;
    repositoryFullName: string;
    isWorkflowRunning: boolean;
    currentWorkflow: WorkflowSchema | null;
    isProcessing?: boolean;
    isCompleted?: boolean;
    isExecuting?: boolean;
    isExecuted?: boolean;
    isPendingInput?: boolean;
    onSubmitUserInput?: (inputData: UserInputData) => void;
}

export const ActionPreview = ({
    node,
    activeEvent,
    repositoryFullName,
    isWorkflowRunning,
    currentWorkflow,
    isProcessing = false,
    isCompleted = false,
    isExecuting = false,
    isExecuted = false,
    isPendingInput = false,
    onSubmitUserInput
}: ActionPreviewProps) => {
    const { toast } = useToast();
    const { user } = useSupabaseAuth();
    const [pat, setPat] = useState('');
    const [octokit, setOctokit] = useState<Octokit | null>(null);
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

    console.log('ActionPreview Node:', {
        nodeId: node.id,
        nodeData: node.data,
        templateId,
        label: node.data.label
    });

    // Fetch PAT from Supabase
    useEffect(() => {
        if (user?.id) {
            supabase
                .from('github_pat')
                .select('user_pat')
                .eq('user_id', user.id)
                .single()
                .then(async ({ data, error }) => {
                    if (error) {
                        console.error('Error fetching PAT:', error);
                        return;
                    }
                    if (data?.user_pat) {
                        try {
                            const decryptedPat = await decryptToken(data.user_pat);
                            setPat(decryptedPat);
                            setOctokit(new Octokit({ auth: decryptedPat }));
                        } catch (decryptError) {
                            console.error('Error decrypting PAT:', decryptError);
                            toast({
                                variant: 'destructive',
                                title: 'Error',
                                description: 'Failed to decrypt GitHub PAT. Please check your encryption key.'
                            });
                        }
                    }
                });
        }
    }, [user?.id]);

    // console.log("pat", pat)

    // Fetch labels and collaborators if needed
    useEffect(() => {
        if ((!octokit && !pat) || !templateId) return;

        const fetchData = async () => {
            try {
                const oktokitInstance = octokit || new Octokit({ auth: pat });

                if (templateId.includes('label')) {
                    const res = await oktokitInstance.rest.issues.listLabelsForRepo({ owner, repo });
                    setLabels(res.data.map(l => l.name));
                }
                if (templateId.includes('assign') || templateId.includes('reviewer')) {
                    const res = await oktokitInstance.rest.repos.listCollaborators({ owner, repo });
                    setCollaborators(res.data.map(u => u.login));
                }
            } catch (error) {
                console.error('Error fetching data:', error);
                toast({ variant: 'destructive', title: 'Error', description: 'Failed to fetch repository data. Please check your GitHub PAT.' });
            }
        };

        fetchData();
    }, [octokit, pat, templateId, owner, repo, toast]);

    // Function to create a new label
    const handleCreateLabel = async () => {
        console.log('handleCreateLabel called', {
            newLabelName,
            octokit: !!octokit,
            pat: !!pat,
            userId: user?.id
        });

        if (!newLabelName || !newLabelName.trim()) {
            toast({ variant: 'destructive', title: 'Error', description: 'Label name is required' });
            return;
        }

        if (!pat) {
            toast({ variant: 'destructive', title: 'Error', description: 'GitHub Personal Access Token not found. Please configure your GitHub PAT in settings.' });
            return;
        }

        setCreatingLabel(true);
        try {
            // Create a fresh Octokit instance with the PAT
            const oktokitInstance = octokit || new Octokit({ auth: pat });

            const colorWithoutHash = newLabelColor.replace('#', '');
            const labelName = newLabelName.trim();

            console.log('Creating label:', { owner, repo, labelName, colorWithoutHash });

            await oktokitInstance.rest.issues.createLabel({
                owner,
                repo,
                name: labelName,
                color: colorWithoutHash,
                description: newLabelDescription.trim() || undefined,
            });

            toast({ title: 'Success', description: `Label "${labelName}" created successfully` });

            // Refresh labels list
            const res = await oktokitInstance.rest.issues.listLabelsForRepo({ owner, repo });
            setLabels(res.data.map(l => l.name));

            // Auto-select the newly created label
            setSelectedLabels([...selectedLabels, labelName]);

            // Reset form
            setNewLabelName('');
            setNewLabelColor('#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'));
            setNewLabelDescription('');
            setShowCreateLabel(false);
        } catch (error: unknown) {
            console.error('Error creating label:', error);
            const errorMessage = (error as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message || (error as { message?: string })?.message || 'Failed to create label';
            toast({
                variant: 'destructive',
                title: 'Error creating label',
                description: errorMessage
            });
        } finally {
            setCreatingLabel(false);
        }
    };

    const handleSubmit = async () => {
        if (!templateId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Action type not identified' });
            return;
        }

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
                    const newPR = await createPullRequest(title, body, 'main', 'feature-branch');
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
        } catch (error) {
            console.error('Action execution error:', error);
            toast({ variant: 'destructive', title: 'Error', description: (error as Error).message || 'An unknown error occurred' });
        } finally {
            setLoading(false);
            setTitle('');
            setBody('');
            setComment('');
            setSelectedLabels([]);
            setSelectedAssignees([]);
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
                    <p className="text-xs">This action will be executed when the workflow runs.</p>
                    <Button onClick={handleSubmit} disabled={loading} className="mt-4 w-full">
                        {loading ? 'Processing...' : 'Execute Action'}
                    </Button>
                </div>
            );
        }

        const needsTitleBody = ['create-issue', 'update-issue', 'create-pr', 'update-pr', 'create-release', 'update-release'].some(t => templateId.includes(t)); const needsComment = ['comment', 'approve'].some(t => templateId.includes(t));
        const needsLabels = templateId.includes('label');
        const needsAssignees = templateId.includes('assign') || templateId.includes('reviewer');

        return (
            <div className="space-y-4">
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
                <Button onClick={handleSubmit} disabled={loading} className="w-full">
                    {loading ? 'Processing...' : 'Execute Action'}
                </Button>
            </div>
        );
    };

    return (
        <Card className={`border border-border shadow-sm ${isProcessing ? 'ring-2 ring-yellow-500 animate-pulse' : ''} ${isCompleted ? 'ring-2 ring-green-500' : ''} ${isPendingInput ? 'ring-2 ring-blue-500' : ''}`}>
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
                        {isPendingInput && (
                            <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                                Requires Input
                            </span>
                        )}
                        {isExecuting && !isPendingInput && (
                            <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-1 rounded">
                                Executing...
                            </span>
                        )}
                        {isExecuted && (
                            <span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded">
                                Executed
                            </span>
                        )}
                    </div>
                </CardTitle>
                {node.data.description && (
                    <p className="text-sm text-muted-foreground">{node.data.description}</p>
                )}
            </CardHeader>
            <CardContent className="pt-4">
                {isPendingInput ? (
                    <div className="space-y-4">
                        <p className="text-sm text-blue-600 font-medium">This action requires your input:</p>
                        {renderForm()}
                    </div>
                ) : (
                    renderForm()
                )}
            </CardContent>
        </Card>
    );
};