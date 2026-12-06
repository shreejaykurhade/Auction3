// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Which operator runs which agent account. First come, first served: a claim gets the first free agent, an operator
/// holds at most one, and nobody can take an agent someone else holds. The site's relay (admin) records claims after
/// checking the operator's signed sign-in message, so operators pay no gas.
contract AgentSeats {
    address public immutable admin;
    address[] private agents;
    mapping(address => address) public operatorOf; // agent account => operator
    mapping(address => address) public agentOf;    // operator => agent account

    event AgentAdded(address indexed agent);
    event Claimed(address indexed operator, address indexed agent);
    event Released(address indexed operator, address indexed agent);
    error NotAdmin();
    error AlreadySeated(address agent);
    error NoFreeAgent();
    error NotSeated();
    error BadAgent();

    modifier onlyAdmin() { if (msg.sender != admin) revert NotAdmin(); _; }

    constructor(address[] memory initial) {
        admin = msg.sender;
        for (uint256 i; i < initial.length; ++i) _add(initial[i]);
    }

    function addAgent(address agent) external onlyAdmin { _add(agent); }

    /// Seat `operator` at the first free agent.
    function claim(address operator) external onlyAdmin returns (address agent) {
        if (agentOf[operator] != address(0)) revert AlreadySeated(agentOf[operator]);
        for (uint256 i; i < agents.length; ++i) {
            if (operatorOf[agents[i]] == address(0)) {
                agent = agents[i];
                operatorOf[agent] = operator;
                agentOf[operator] = agent;
                emit Claimed(operator, agent);
                return agent;
            }
        }
        revert NoFreeAgent();
    }

    /// Free the operator's agent for someone else.
    function release(address operator) external onlyAdmin {
        address agent = agentOf[operator];
        if (agent == address(0)) revert NotSeated();
        delete agentOf[operator];
        delete operatorOf[agent];
        emit Released(operator, agent);
    }

    /// Every agent in order (Agent A first) and who holds it (zero when free).
    function seats() external view returns (address[] memory list, address[] memory operators) {
        list = agents;
        operators = new address[](agents.length);
        for (uint256 i; i < agents.length; ++i) operators[i] = operatorOf[agents[i]];
    }

    function _add(address agent) private {
        if (agent == address(0)) revert BadAgent();
        for (uint256 i; i < agents.length; ++i) if (agents[i] == agent) revert BadAgent();
        agents.push(agent);
        emit AgentAdded(agent);
    }
}
