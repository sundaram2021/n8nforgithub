import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { WorkflowSchema, WorkflowElement, WorkflowState } from '../../components/worrkflow/types';

const initialState: WorkflowState = {
    currentWorkflow: null,
    elements: [],
    isDirty: false,
    isLoading: false,
    error: null,
};

// Fixed fetchWorkflow to make an actual API call
export const fetchWorkflow = createAsyncThunk(
  'workflow/fetchWorkflow',
  async (workflowId: string, { rejectWithValue }) => {
    try {
      // Make actual API call to fetch workflow data
      const response = await fetch(`/api/workflows/${workflowId}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch workflow');
      }
      
      const workflowData: WorkflowSchema = await response.json();
      return workflowData;
    } catch (error) {
      return rejectWithValue('Failed to fetch workflow');
    }
  }
);

const workflowSlice = createSlice({
    name: 'workflow',
    initialState,
    reducers: {
        setCurrentWorkflow(state, action: PayloadAction<WorkflowSchema>) {
            state.currentWorkflow = action.payload;
            if (action.payload?.elements) {
                // Parse elements if they're stored as JSON string
                const elements = typeof action.payload.elements === 'string' 
                    ? JSON.parse(action.payload.elements) 
                    : action.payload.elements;
                state.elements = elements;
            }
            state.isDirty = false;
            state.error = null;
        },
        
        updateElements(state, action: PayloadAction<WorkflowElement[]>) {
            state.elements = action.payload;
            state.isDirty = true; // Mark as dirty when elements change
        },
        
        createNewWorkflow(state, action: PayloadAction<{ name: string; repoName: string; triggerEvent: string }>) {
            state.currentWorkflow = {
                id: '',
                user_id: '',
                trigger_event: action.payload.triggerEvent,
                name: action.payload.name,
                repo_name: action.payload.repoName,
                elements: [],
                is_editing: false,
                is_notification_stopped: false,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            };
            state.elements = [];
            state.isDirty = true;
            state.error = null;
        },
        
        updateWorkflowName(state, action: PayloadAction<string>) {
            if (state.currentWorkflow) {
                state.currentWorkflow.name = action.payload;
                state.isDirty = true;
            }
        },
        
        updateTriggerEvent(state, action: PayloadAction<string>) {
            if (state.currentWorkflow) {
                state.currentWorkflow.trigger_event = action.payload;
                state.isDirty = true;
            }
        },
        
        setLoading(state, action: PayloadAction<boolean>) {
            state.isLoading = action.payload;
        },
        
        setError(state, action: PayloadAction<string | null>) {
            state.error = action.payload;
            state.isLoading = false;
        },
        
        clearError(state) {
            state.error = null;
        },
        
        markAsSaved(state) {
            state.isDirty = false;
        },
        
        resetWorkflow(state) {
            state.currentWorkflow = null;
            state.elements = [];
            state.isDirty = false;
            state.isLoading = false;
            state.error = null;
        },
    },
    extraReducers: (builder) => {
        builder
        .addCase(fetchWorkflow.pending, (state) => {
            state.isLoading = true;
            state.error = null;
        })
        .addCase(fetchWorkflow.fulfilled, (state, action: PayloadAction<WorkflowSchema>) => {
            state.isLoading = false;
            state.currentWorkflow = action.payload;
            state.elements = typeof action.payload.elements === 'string' 
            ? JSON.parse(action.payload.elements) 
            : action.payload.elements;
            state.isDirty = false;
        })
        .addCase(fetchWorkflow.rejected, (state, action) => {
            state.isLoading = false;
            state.error = action.payload as string;
        });
    },
});

export const { 
    setCurrentWorkflow, 
    updateElements, 
    createNewWorkflow,
    updateWorkflowName,
    updateTriggerEvent,
    setLoading,
    setError,
    clearError,
    markAsSaved,
    resetWorkflow,
} = workflowSlice.actions;

export default workflowSlice.reducer;