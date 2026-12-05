// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from '@openzeppelin/contracts/utils/ReentrancyGuard.sol';
import {AssetEscrow} from './AssetEscrow.sol';

contract MarketFormats is AssetEscrow, ReentrancyGuard {
    enum Kind { Dutch, Sealed, Batch, Prediction }
    struct Market {
        Kind kind;
        address creator;
        Asset asset;
        uint64 start;
        uint64 close;
        uint64 revealEnd;
        uint128 ceiling;
        uint128 floor;
        address winner;
        uint128 result;
        bool settled;
        string title;
    }
    struct Order { address trader; uint128 points; uint256 tokenId; }
    mapping(uint256 => Market) private markets;
    mapping(uint256 => mapping(address => bytes32)) public commitments;
    mapping(uint256 => Order[]) private buys;
    mapping(uint256 => Order[]) private sells;
    mapping(uint256 => mapping(address => bool)) public ordered;
    mapping(uint256 => mapping(address => uint8)) public picks;
    mapping(uint256 => uint256[3]) public tally;
    mapping(uint256 => uint8) public outcomes;
    uint256 public count;
    event Opened(uint256 indexed id, Kind kind, address indexed creator);
    event Finalized(uint256 indexed id, address winner, uint128 points, uint256 paymentWei);
    event Revealed(uint256 indexed id, address indexed bidder, uint128 points);
    event Picked(uint256 indexed id, address indexed voter, uint8 outcome);
    event BatchFill(uint256 indexed id, address seller, address buyer, uint256 tokenId, uint128 points);
    error Invalid();

    function getMarket(uint256 id) external view returns (Market memory) { return markets[id]; }
    function getBook(uint256 id) external view returns (Order[] memory buyOrders, Order[] memory sellOrders) { return (buys[id], sells[id]); }
    function getTally(uint256 id) external view returns (uint256[3] memory) { return tally[id]; }

    /// Prediction: asset must be empty. Batch: asset is the template every sell order matches
    /// (ERC721: any token of the collection; ERC20/ERC1155: `amount` units per order).
    function open(Kind kind, string calldata title, Asset calldata asset, uint64 secondsOpen, uint64 revealSeconds, uint128 ceiling, uint128 floor) external nonReentrant returns (uint256 id) {
        if (bytes(title).length == 0 || bytes(title).length > 160 || secondsOpen < 60 || secondsOpen > 30 days) revert Invalid();
        if (kind == Kind.Prediction) { if (asset.token != address(0)) revert Invalid(); }
        else {
            _checkAsset(asset);
            if (kind == Kind.Batch && asset.standard == Standard.Ownership) revert Invalid();
        }
        if (kind == Kind.Dutch && (ceiling <= floor || floor == 0)) revert Invalid();
        if (kind == Kind.Sealed && (revealSeconds < 60 || revealSeconds > 7 days || floor == 0)) revert Invalid();
        id = ++count;
        uint64 start = uint64(block.timestamp);
        uint64 close = start + secondsOpen;
        markets[id] = Market(kind, msg.sender, asset, start, close, kind == Kind.Sealed ? close + revealSeconds : close, ceiling, floor, address(0), 0, false, title);
        if (kind == Kind.Dutch || kind == Kind.Sealed) _pull(asset, msg.sender);
        emit Opened(id, kind, msg.sender);
    }

    function dutchPrice(uint256 id) public view returns (uint128) {
        Market storage m = markets[id];
        if (m.creator == address(0) || m.kind != Kind.Dutch) revert Invalid();
        if (block.timestamp >= m.close) return m.floor;
        return m.ceiling - uint128(uint256(m.ceiling - m.floor) * (block.timestamp - m.start) / (m.close - m.start));
    }

    function takeDutch(uint256 id, uint128 maxPoints) external nonReentrant {
        Market storage m = markets[id];
        uint128 price = dutchPrice(id);
        if (m.settled || block.timestamp >= m.close || msg.sender == m.creator || price > maxPoints) revert Invalid();
        m.winner = msg.sender;
        m.result = price;
        _finishItem(id, m);
    }

    function commit(uint256 id, bytes32 hash) external {
        Market storage m = markets[id];
        if (m.kind != Kind.Sealed || msg.sender == m.creator || block.timestamp >= m.close || hash == bytes32(0)) revert Invalid();
        commitments[id][msg.sender] = hash;
    }

    function reveal(uint256 id, uint128 points, bytes32 salt) external {
        Market storage m = markets[id];
        bytes32 actual = keccak256(abi.encode(block.chainid, address(this), id, msg.sender, points, salt));
        if (m.kind != Kind.Sealed || block.timestamp < m.close || block.timestamp >= m.revealEnd || points < m.floor || commitments[id][msg.sender] != actual) revert Invalid();
        delete commitments[id][msg.sender];
        if (points > m.result) { m.result = points; m.winner = msg.sender; }
        emit Revealed(id, msg.sender, points);
    }

    function order(uint256 id, bool sell, uint128 points, uint256 tokenId) external nonReentrant {
        Market storage m = markets[id];
        if (m.kind != Kind.Batch || block.timestamp >= m.close || points == 0 || ordered[id][msg.sender]) revert Invalid();
        Order[] storage book = sell ? sells[id] : buys[id];
        if (book.length >= 12) revert Invalid();
        ordered[id][msg.sender] = true;
        book.push(Order(msg.sender, points, tokenId));
        uint256 index = book.length - 1;
        while (index > 0 && (sell ? book[index - 1].points > points : book[index - 1].points < points)) {
            book[index] = book[index - 1];
            --index;
        }
        book[index] = Order(msg.sender, points, tokenId);
        if (sell) _pull(_unit(m.asset, tokenId), msg.sender);
    }

    function closeAuction(uint256 id) external nonReentrant {
        Market storage m = markets[id];
        if (m.creator == address(0) || m.settled || block.timestamp < m.revealEnd || m.kind == Kind.Prediction) revert Invalid();
        if (m.kind != Kind.Batch) { _finishItem(id, m); return; }
        m.settled = true;
        Order[] storage buyers = buys[id];
        Order[] storage sellers = sells[id];
        uint256 matched;
        while (matched < buyers.length && matched < sellers.length && buyers[matched].points >= sellers[matched].points) ++matched;
        if (matched > 0) m.result = sellers[matched - 1].points;
        for (uint256 i; i < sellers.length; ++i) {
            address receiver = i < matched ? buyers[i].trader : sellers[i].trader;
            _push(_unit(m.asset, sellers[i].tokenId), receiver);
            if (i < matched) emit BatchFill(id, sellers[i].trader, receiver, sellers[i].tokenId, m.result);
        }
        emit Finalized(id, address(0), m.result, 0);
    }

    function pick(uint256 id, uint8 outcome) external {
        Market storage m = markets[id];
        if (m.kind != Kind.Prediction || block.timestamp >= m.close || outcome < 1 || outcome > 3 || picks[id][msg.sender] != 0) revert Invalid();
        picks[id][msg.sender] = outcome;
        ++tally[id][outcome - 1];
        emit Picked(id, msg.sender, outcome);
    }

    function resolve(uint256 id, uint8 outcome) external {
        Market storage m = markets[id];
        if (m.kind != Kind.Prediction || msg.sender != m.creator || block.timestamp < m.close || m.settled || outcome < 1 || outcome > 3) revert Invalid();
        m.settled = true;
        outcomes[id] = outcome;
        emit Finalized(id, address(0), outcome, 0);
    }

    function _finishItem(uint256 id, Market storage m) private {
        m.settled = true;
        _push(m.asset, m.winner == address(0) ? m.creator : m.winner);
        emit Finalized(id, m.winner, m.result, 0);
    }

    /// One batch unit: ERC721 orders name their own token; fungible orders use the template.
    function _unit(Asset memory template, uint256 tokenId) private pure returns (Asset memory unit) {
        unit = template;
        if (template.standard == Standard.ERC721) unit.id = tokenId;
    }
}
