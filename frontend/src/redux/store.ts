import { configureStore } from '@reduxjs/toolkit';
import workflowReducer from './slices/workflow-slice';

export default configureStore({
    reducer: {
        workflow: workflowReducer,
    },
});